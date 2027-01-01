// エンジンが出した形（glb）を、そのまま舞台に立たせる。どんな形でも、同じ決まりで動く。
// - 入れ物（base、lid）は、選んだ色。基板の緑は黒くする。部品は、形の中の色のまま。
// - ひらく時は、下から、入れ物、基板と部品、ふた、ふたの上に出ている物、の順に離れる。
// - ふたの上に出ている物は、指で押せる。
// - 透ける材質を持つ部品は、光る部品。ふたの、その真上が光る。
// - 写す広さと高さは、形の大きさから決める。

import { Box3, BufferGeometry, CircleGeometry, Color, Group, type Material, Mesh, MeshStandardMaterial, type Object3D, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Actor, type View } from './actor';
import type { Size } from './box';
import { readShape } from './file';
import { ghost, type Look, type Plain, plastic, real, veil } from './materials';
import { clamp, Spring } from './spring';

/** ひらいた時に離れる高さ（ふたの高さの何倍か） */
const LIFT = { board: 0.55, lid: 1.25, outer: 1.7 } as const;
/** 光の広がり（mm） */
const LIGHT_SIZE = 18;
/** 夜に、にじむ広がり（mm） */
const GLARE_SIZE = 84;
/** 押し込む深さ（mm） */
const PRESS = -3.4;
const UP = new Vector3(0, 1, 0);

interface Piece {
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
}

type Layer = 'base' | 'lid' | 'board' | 'outer';

const layerOf = (name: string): Layer => (name === 'base' || name === 'lid' ? name : name === 'board' || name.startsWith('part:') ? 'board' : 'outer');
const nameOf = (node: Object3D): string => (typeof node.userData.name === 'string' ? node.userData.name : node.name);

/** 形の中の1つの物を、材質ごとの形にする。glb は m、ここは mm。どちらも y が上 */
function piecesOf(node: Object3D): Piece[] {
  const pieces: Piece[] = [];
  node.traverse((object) => {
    if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
    const source = object.geometry as BufferGeometry;
    const plain = new BufferGeometry();
    plain.setAttribute('position', source.attributes.position.clone());
    plain.setAttribute('normal', source.attributes.normal.clone());
    plain.setIndex(source.index?.clone() ?? null);
    const geometry = (plain.index ? plain.toNonIndexed() : plain).applyMatrix4(object.matrixWorld).scale(1000, 1000, 1000);
    pieces.push({ geometry, material: object.material });
  });
  return pieces;
}

function boxOf(pieces: readonly Piece[]): Box3 {
  const box = new Box3();
  for (const { geometry } of pieces) {
    geometry.computeBoundingBox();
    if (geometry.boundingBox) box.union(geometry.boundingBox);
  }
  return box;
}

/** 同じ材質の形を、1つにまとめる */
function build(pieces: readonly Piece[], pick: (piece: Piece) => Material): Group {
  const sorted = new Map<Material, BufferGeometry[]>();
  for (const piece of pieces) {
    const material = pick(piece);
    const list = sorted.get(material);
    if (list) list.push(piece.geometry);
    else sorted.set(material, [piece.geometry]);
  }
  const group = new Group();
  for (const [material, list] of sorted) group.add(new Mesh(list.length > 1 ? mergeGeometries(list) : list[0], material));
  return group;
}

/** 形の大きさから、写し方を決める */
function viewOf(size: Vector3, lidTop: number, outerTop: number, rise: number): View {
  const across = Math.hypot(size.x, size.z);
  const el = clamp(20 + (34 * size.y) / across, 24, 32);
  const openTop = Math.max(lidTop + rise * LIFT.lid, outerTop > 0 ? outerTop + rise * LIFT.outer : 0) + 3;
  const angle = (el * Math.PI) / 180;
  const tall = openTop * Math.cos(angle) + size.z * Math.sin(angle);
  const span = across * 1.42;
  return { el, span, at: size.y * 0.4, yaw: -0.5, top: size.y + 1, open: Math.max(tall * 1.38, span * 1.12), openAt: openTop * 0.4, openTop };
}

const SKIN = 'diffuseColor.rgb = vec3(.90, .90, .905) * uTone;';
const skinOf = (tone: Color): Color => new Color(0.9, 0.9, 0.905).multiply(tone);
/** ふたの上に出ている物は、白い入れ物には黒、黒い入れ物には少し明るい黒 */
const OUTER = 'diffuseColor.rgb = mix(vec3(.075), vec3(.022, .0225, .025), step(.5, uTone.r));';
const outerOf = (tone: Color): Color => (tone.r < 0.5 ? new Color(0.075, 0.075, 0.075) : new Color(0.022, 0.0225, 0.025));
/** 光の芯の半径（mm） */
const CORE = 1.7;
/** n は夜の深さ。暗いと、光が遠くまで見える */
const LIGHT = `varying vec2 u; uniform float k, n; uniform vec3 c;
  void main() {
    float s = 9. + 13. * n, r = length(u) * s, core = smoothstep(1.85, 1.55, r), halo = exp(-max(0., r - 1.7) * mix(.62, .17, n)) * .55 * smoothstep(s, s * .5, r);
    gl_FragColor = vec4(mix(c, vec3(1.), core * .72), max(core, halo) * k);
  }`;

interface Sorted {
  base: Piece[];
  lid: Piece[];
  board: Piece[];
  outer: Piece[][];
  /** 光る部品の、真上から見た所と色 */
  glowing: { x: number; z: number; color: Color }[];
  /** 部品の記号と、ある所 */
  parts: { ref: string; box: Box3 }[];
}

/** 形の中の物を、役ごとに分ける */
function sort(scene: Object3D): Sorted {
  scene.updateMatrixWorld(true);
  const root = scene.getObjectByName('lattice') ?? scene;
  const sorted: Sorted = { base: [], lid: [], board: [], outer: [], glowing: [], parts: [] };
  for (const node of root.children) {
    const pieces = piecesOf(node);
    if (pieces.length === 0) continue;
    const layer = layerOf(nameOf(node));
    if (layer === 'outer') {
      sorted.outer.push(pieces);
      continue;
    }
    sorted[layer].push(...pieces);
    const ref = /^part:(.+)$/.exec(nameOf(node))?.[1];
    if (ref) sorted.parts.push({ ref, box: boxOf(pieces).expandByScalar(0.4) });
    const clear = layer === 'board' ? pieces.find(({ material }) => material.opacity < 1) : undefined;
    if (!clear) continue;
    const middle = boxOf(pieces).getCenter(new Vector3());
    sorted.glowing.push({ x: middle.x, z: middle.z, color: clear.material.color });
  }
  return sorted;
}

export class Model extends Actor {
  readonly size: Size;
  private readonly rise: number;
  private readonly base_: Group;
  private readonly lid: Group;
  private readonly board: Group;
  private readonly outer: { group: Group; press: Spring }[];
  private readonly soft: Group[];
  private readonly lights: Mesh<PlaneGeometry, ShaderMaterial>[];
  private readonly lamp = new Spring(0, 30, 11);
  private readonly parts: Sorted['parts'];

  static async load(url: string): Promise<Model> {
    return new Model((await new GLTFLoader().parseAsync(await readShape(url), '')).scene);
  }

  constructor(scene: Object3D) {
    const sorted = sort(scene);
    const whole = boxOf([...sorted.base, ...sorted.lid, ...sorted.board, ...sorted.outer.flat()]);
    const size = whole.getSize(new Vector3());
    const lidTop = sorted.lid.length ? boxOf(sorted.lid).max.y : size.y;
    const outerTop = sorted.outer.length ? boxOf(sorted.outer.flat()).max.y : 0;
    const rise = Math.max(lidTop, 14) * 1.6;
    super(viewOf(size, lidTop, outerTop, rise));
    this.size = [size.x, size.z, size.y];
    this.rise = rise;
    this.parts = sorted.parts;

    const { uniforms } = this;
    uniforms.uTone = { value: this.tone };
    const head = 'uniform vec3 uTone;';
    const plain = (colorOf: (tone: Color) => Color): Plain => (geometry) => [[geometry, { color: colorOf(this.tone) }]];
    const skin = real(plastic(0xffffff, { roughness: 0.36, clearcoat: 0.35 }), uniforms, { head, paint: SKIN, plain: plain(skinOf) });
    const cap = real(plastic(0xffffff, { roughness: 0.42, clearcoat: 0.25 }), uniforms, { head, paint: OUTER, plain: plain(outerOf) });
    const dark = real(plastic(0x0b0c0e, { roughness: 0.5 }), uniforms);
    const own = new Map<Material, Material>();
    const inside = ({ material }: Piece): Material => {
      if (material.color.g > material.color.r * 2) return dark;
      let made = own.get(material);
      if (!made) {
        made = real(new MeshStandardMaterial({ color: material.color, metalness: material.metalness, roughness: material.roughness }), uniforms);
        own.set(material, made);
      }
      return made;
    };
    this.base_ = build(sorted.base, () => skin);
    this.lid = build(sorted.lid, () => skin);
    this.board = build(sorted.board, inside);
    this.outer = sorted.outer.map((pieces) => ({ group: build(pieces, () => cap), press: new Spring(0, 900, 34) }));
    const outside = [this.base_, this.lid, ...this.outer.map(({ group }) => group)];
    this.body.add(...outside, this.board);

    const film = ghost(uniforms, { strength: 1.2 });
    this.soft = outside.flatMap((group, index) => group.children.map((mesh) => veil((mesh as Mesh).geometry, film, 10 + index * 2)));
    for (const group of this.soft) this.body.add(group);

    this.lights = sorted.glowing.map(({ x, z, color }) => {
      const light = new Mesh(
        new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new ShaderMaterial({
          uniforms: { k: { value: 0 }, n: { value: 0 }, c: { value: color.clone().lerp(new Color(0xffa030), 0.55) } },
          transparent: true,
          depthWrite: false,
          vertexShader: 'varying vec2 u; void main() { u = (uv - .5) * 2.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
          fragmentShader: LIGHT,
        }),
      );
      light.position.set(x, lidTop + 0.05, z);
      light.userData.noShadow = true;
      light.material.userData.plain = (): [BufferGeometry, Partial<Look>][] => {
        const tint = light.material.uniforms.c.value as Color;
        return [[new CircleGeometry(CORE / LIGHT_SIZE, 32).rotateX(-Math.PI / 2), { color: tint, emissive: tint }]];
      };
      light.renderOrder = 6;
      this.lid.add(light);
      this.shine(this.lid, light.position, UP, light.material.uniforms.c.value as Color, GLARE_SIZE, () => this.lamp.x);
      return light;
    });
  }

  override glow(on: boolean, jump = false): void {
    this.lamp.set(on && this.lights.length > 0 ? 1 : 0, jump);
  }

  override play(name: string): void {
    if (name === 'test') {
      this.outer.forEach((_, index) => this.after(index * 0.24, () => this.press(index)));
      if (this.lights.length) [0.5, 0.8, 1.1].forEach((time, index) => this.after(time, () => this.glow(index % 2 === 1)));
    } else if (name === 'hello') this.press(0);
    else if (name === 'spin') this.yaw.set(this.yaw.to + Math.PI * 2);
    else if (name.startsWith('press:')) this.press(Number(name.slice('press:'.length)));
  }

  override touch(object: Object3D, point: Vector3): boolean | string {
    if (this.open.to > 0.5) return this.partAt(object, point) ?? false;
    const index = this.outer.findIndex(({ group }) => {
      for (let node: Object3D | null = object; node; node = node.parent) if (node === group) return true;
      return false;
    });
    if (index < 0) return false;
    this.press(index);
    return true;
  }

  /** 触った所にある部品の記号。重なっていれば、小さい方 */
  private partAt(object: Object3D, point: Vector3): string | null {
    if (!this.board.children.includes(object)) return null;
    const at = this.board.worldToLocal(point.clone());
    const found = this.parts.filter(({ box }) => box.containsPoint(at));
    const volume = ({ box }: { box: Box3 }) => {
      const size = box.getSize(new Vector3());
      return size.x * size.y * size.z;
    };
    return found.sort((a, b) => volume(a) - volume(b))[0]?.ref ?? null;
  }

  protected override still(): void {
    this.lamp.set(0, true);
    for (const { press } of this.outer) press.set(0, true);
  }

  private press(index: number): void {
    const press = this.outer[index]?.press;
    if (!press) return;
    press.set(PRESS);
    this.after(0.13, () => press.set(0));
  }

  update(dt: number): boolean {
    let live = this.base(dt);
    const open = this.open.x;
    this.board.position.y = this.rise * LIFT.board * open;
    this.lid.position.y = this.rise * LIFT.lid * open;
    for (const { group, press } of this.outer) {
      if (press.busy) live = true;
      group.position.y = this.rise * LIFT.outer * open + press.step(dt);
    }
    if (this.lamp.busy) live = true;
    this.lamp.step(dt);
    const wide = LIGHT_SIZE * (1 + (13 / 9) * this.night);
    for (const light of this.lights) {
      light.material.uniforms.k.value = this.lamp.x;
      light.material.uniforms.n.value = this.night;
      light.scale.set(wide, 1, wide);
      light.visible = this.lamp.x > 0.01;
    }
    const some = this.solid || this.mixed;
    this.base_.visible = some;
    this.lid.visible = some;
    for (const { group } of this.outer) group.visible = some;
    for (const group of this.soft) group.visible = !this.solid || this.mixed;
    // 閉じていても、穴から出ている部品（スイッチ、差し口）は見える
    this.board.visible = some;
    return live;
  }
}
