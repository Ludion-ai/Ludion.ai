// エンジンが出した形（glb）を、そのまま舞台に立たせる。どんな形でも、同じ決まりで動く。
// - 入れ物（base、lid）は、選んだ色。基板の緑は黒くする。部品は、形の中の色のまま。
// - ひらく時は、下から、入れ物、基板と部品、ふた、ふたの上に出ている物、の順に離れる。
// - ふたの上に出ている物は、指で押せる。上に何も付いていないボタンは、その押す所だけが沈む。
// - 透ける材質を持つ部品は、光る部品。ふたの、その真上が光る。ふたを上げると、光は、その部品の所に残る。
// - 写す広さと高さは、形の大きさから決める。

import { Box3, BufferGeometry, CircleGeometry, Color, Group, type Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Actor, type Grip, type Socket, type View } from './actor';
import type { Size } from './box';
import { readShape } from './file';
import { ghost, type Look, type Plain, plastic, real, veil } from './materials';
import { clamp, Spring } from './spring';

/** ひらいた時に離れる高さ（ふたの高さの何倍か） */
const LIFT = { board: 0.55, lid: 1.25, panel: 1.25, outer: 1.7 } as const;
/** 光の広がり（mm） */
const LIGHT_SIZE = 18;
/** 夜に、にじむ広がり（mm） */
const GLARE_SIZE = 84;
/** 押し込む深さ（mm）。形が言わない時と、目に見えるための、いちばん浅い所 */
const DEEP = { usual: 3.4, least: 0.9 } as const;
const UP = new Vector3(0, 1, 0);
/** 回している間だけ、つまみのまわりに浮く目盛り：つまみのふちからの間、線の長さと幅（mm）、回し終わってから消えるまで（秒） */
const DIAL = { gap: 2.4, long: 2.2, wide: 0.42, stays: 0.8 } as const;

interface Piece {
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
}

type Layer = 'base' | 'lid' | 'board' | 'panel' | 'outer';

const nameOf = (node: Object3D): string => (typeof node.userData.name === 'string' ? node.userData.name : node.name);
/** その物の、部品の記号（part:D1、keycap:SW1）。1つの部品をいくつかに分けた形では、後ろに、どこかを言う言葉が付く */
const refOf = (name: string): string | null => /^[^:]+:(\S+)/.exec(name)?.[1] ?? null;

function layerOf(node: Object3D): Layer {
  const name = nameOf(node);
  if (name === 'base' || name === 'lid' || name === 'board') return name;
  if (!name.startsWith('part:')) return 'outer';
  // ふたに留めてある部品は、ふたといっしょに離れる
  return node.userData.with === 'lid' ? 'panel' : 'board';
}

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

/** 指で動かせる所の形 */
interface Loose {
  ref: string | null;
  pieces: Piece[];
  /** 指が届く広さ。押す所だけが沈む部品では、その体も入れる */
  reach: Box3;
  deep: number;
  layer: 'board' | 'panel' | 'outer';
}

interface Sorted {
  base: Piece[];
  lid: Piece[];
  board: Piece[];
  /** ふたに留めてある部品 */
  panel: Piece[];
  loose: Loose[];
  /** 光る部品の、上の面の真ん中と、色 */
  glowing: { ref: string; at: Vector3; color: Color }[];
  /** 部品の記号と、ある所 */
  parts: { ref: string; box: Box3 }[];
}

const topOf = ({ geometry }: Piece): number => {
  geometry.computeBoundingBox();
  return geometry.boundingBox?.max.y ?? 0;
};

/** 光の色。形が言っていれば、その色（白い光は白）。言わなければ、透ける所の色を、電球の色に寄せる */
function lightOf(node: Object3D, clear: Piece): Color {
  const rgb = (node.userData.light as { rgb?: readonly [number, number, number] } | undefined)?.rgb;
  return rgb ? new Color(...rgb) : clear.material.color.clone().lerp(new Color(0xffa030), 0.55);
}

/** 形の中の物を、役ごとに分ける */
function sort(scene: Object3D): Sorted {
  scene.updateMatrixWorld(true);
  const root = scene.getObjectByName('ludion') ?? scene.getObjectByName('lattice') ?? scene;
  const sorted: Sorted = { base: [], lid: [], board: [], panel: [], loose: [], glowing: [], parts: [] };
  const deepOf = (press: unknown): number => (typeof press === 'number' ? Math.max(press, DEEP.least) : DEEP.usual);
  /** 部品の記号と、押しこめる深さ */
  const presses = new Map(root.children.map((node) => [refOf(nameOf(node)), node.userData.press_mm as unknown] as const).filter(([, press]) => typeof press === 'number'));
  const capped = new Set(root.children.filter((node) => layerOf(node) === 'outer').map((node) => refOf(nameOf(node))));
  for (const node of root.children) {
    const pieces = piecesOf(node);
    if (pieces.length === 0) continue;
    const layer = layerOf(node);
    const ref = refOf(nameOf(node));
    if (layer === 'outer') {
      sorted.loose.push({ ref, pieces, reach: boxOf(pieces), deep: deepOf(presses.get(ref)), layer });
      continue;
    }
    const clear = layer === 'board' ? pieces.find(({ material }) => material.opacity < 1) : undefined;
    if (ref && clear) {
      const box = boxOf(pieces);
      sorted.glowing.push({ ref, at: box.getCenter(new Vector3()).setY(box.max.y), color: lightOf(node, clear) });
    }
    if (ref) sorted.parts.push({ ref, box: boxOf(pieces).expandByScalar(0.4) });
    if (ref && (layer === 'board' || layer === 'panel') && typeof node.userData.press_mm === 'number' && !capped.has(ref)) {
      // 押す所：いちばん上の形と、同じ材質の所
      const { material } = pieces.reduce((high, piece) => (topOf(piece) > topOf(high) ? piece : high));
      sorted.loose.push({ ref, pieces: pieces.filter((piece) => piece.material === material), reach: boxOf(pieces), deep: deepOf(node.userData.press_mm), layer });
      sorted[layer].push(...pieces.filter((piece) => piece.material !== material));
    } else sorted[layer].push(...pieces);
  }
  return sorted;
}

/** 指で動かせる所。押すと沈み、回すと、その真ん中で回る */
interface Mover extends Pick<Loose, 'ref' | 'reach' | 'deep' | 'layer'> {
  group: Group;
  press: Spring;
  turn: Spring;
  /** 回る真ん中 */
  middle: Vector3;
  dial: Dial | null;
}

/** つまみのまわりに浮く目盛り。つまみと、いっしょに回る。滑らかなつまみでも、どれだけ回したかが見えるように */
interface Dial {
  mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  show: Spring;
  /** あと何秒、出しておくか */
  left: number;
}

function dialOf({ middle, reach }: Mover, turns: number): Dial {
  const size = reach.getSize(new Vector3());
  const from = Math.max(size.x, size.z) / 2 + DIAL.gap;
  const marks = Array.from({ length: turns }, (_, index) =>
    new PlaneGeometry(DIAL.wide, DIAL.long).rotateX(-Math.PI / 2).translate(0, 0, from + DIAL.long / 2).rotateY((index / turns) * Math.PI * 2),
  );
  const mesh = new Mesh(mergeGeometries(marks).translate(middle.x, reach.max.y - 0.6, middle.z), new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  mesh.userData.noShadow = true;
  mesh.raycast = () => undefined;
  mesh.renderOrder = 30;
  return { mesh, show: new Spring(0, 160, 24), left: 0 };
}

interface Light {
  ref: string;
  /** 光の出る所。ふたが閉まっていれば、ふたの上。開いていれば、光る部品の上 */
  place: Group;
  low: number;
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  /** 中の電気が決めた明るさ（0〜1） */
  level: number;
}

export class Model extends Actor {
  readonly size: Size;
  private readonly rise: number;
  private readonly lidTop: number;
  private readonly base_: Group;
  private readonly lid: Group;
  private readonly board: Group;
  private readonly panel: Group;
  private readonly movers: Mover[];
  /** ふたの上に出ている物（movers のうち） */
  private readonly outer: Mover[];
  private readonly soft: Group[];
  private readonly lights: Light[];
  private readonly lamp = new Spring(0, 30, 11);
  private readonly parts: Sorted['parts'];
  /** 全部が入る箱 */
  private readonly whole: Box3;

  static async load(url: string): Promise<Model> {
    return new Model((await new GLTFLoader().parseAsync(await readShape(url), '')).scene);
  }

  constructor(scene: Object3D) {
    const sorted = sort(scene);
    const outer = sorted.loose.flatMap(({ layer, pieces }) => (layer === 'outer' ? pieces : []));
    const whole = boxOf([...sorted.base, ...sorted.lid, ...sorted.board, ...sorted.panel, ...sorted.loose.flatMap(({ pieces }) => pieces)]);
    const size = whole.getSize(new Vector3());
    const lidTop = sorted.lid.length ? boxOf(sorted.lid).max.y : size.y;
    const outerTop = outer.length ? boxOf(outer).max.y : 0;
    const rise = Math.max(lidTop, 14) * 1.6;
    super(viewOf(size, lidTop, outerTop, rise));
    this.size = [size.x, size.z, size.y];
    this.rise = rise;
    this.lidTop = lidTop;
    this.parts = sorted.parts;
    this.whole = whole;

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
    this.panel = build(sorted.panel, inside);
    this.movers = sorted.loose.map(({ pieces, ...loose }) => ({
      ...loose,
      group: build(pieces, loose.layer === 'outer' ? () => cap : inside),
      press: new Spring(0, 900, 34),
      turn: new Spring(0, 700, 38),
      middle: boxOf(pieces).getCenter(new Vector3()),
      dial: null,
    }));
    this.outer = this.movers.filter(({ layer }) => layer === 'outer');
    const outside = [this.base_, this.lid, ...this.outer.map(({ group }) => group)];
    this.body.add(this.base_, this.lid, ...this.movers.map(({ group }) => group), this.board, this.panel);

    const film = ghost(uniforms, { strength: 1.2 });
    this.soft = outside.flatMap((group, index) => group.children.map((mesh) => veil((mesh as Mesh).geometry, film, 10 + index * 2)));
    for (const group of this.soft) this.body.add(group);

    this.lights = sorted.glowing.map(({ ref, at, color }) => {
      const place = new Group();
      place.position.copy(at);
      const mesh = new Mesh(
        new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new ShaderMaterial({
          uniforms: { k: { value: 0 }, n: { value: 0 }, c: { value: color } },
          transparent: true,
          depthWrite: false,
          vertexShader: 'varying vec2 u; void main() { u = (uv - .5) * 2.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
          fragmentShader: LIGHT,
        }),
      );
      mesh.userData.noShadow = true;
      mesh.material.userData.plain = (): [BufferGeometry, Partial<Look>][] => [[new CircleGeometry(CORE / LIGHT_SIZE, 32).rotateX(-Math.PI / 2), { color, emissive: color }]];
      mesh.renderOrder = 6;
      const light: Light = { ref, place, low: at.y, mesh, level: 0 };
      place.add(mesh);
      this.body.add(place);
      this.shine(place, mesh.position, UP, color, GLARE_SIZE, () => this.bright(light));
      return light;
    });
  }

  /** 今の明るさ。電気の通った物では電気が、ほかの物では、点けたか消したかが決める */
  private bright({ level }: Light): number {
    return this.wired ? level : this.lamp.x;
  }

  override lit(part: string, level: number): void {
    for (const light of this.lights) if (light.ref === part) light.level = level;
  }

  override glow(on: boolean, jump = false): void {
    this.lamp.set(on && this.lights.length > 0 ? 1 : 0, jump);
  }

  override play(name: string): void {
    if (name === 'spin') this.yaw.set(this.yaw.to + Math.PI * 2);
    // 電気の通った物は、押したふりをしない。押せば、中のプログラムが答えてしまうはずなので
    else if (this.wired) return;
    else if (name === 'test') {
      this.outer.forEach((_, index) => this.after(index * 0.24, () => this.press(index)));
      if (this.lights.length) [0.5, 0.8, 1.1].forEach((time, index) => this.after(time, () => this.glow(index % 2 === 1)));
    } else if (name === 'hello') this.press(0);
    else if (name.startsWith('press:')) this.press(Number(name.slice('press:'.length)));
  }

  override grips(): readonly Grip[] {
    return this.movers.flatMap(({ ref, reach, group }) => {
      if (ref === null) return [];
      const size = reach.getSize(new Vector3());
      const at = reach.getCenter(new Vector3()).setY(reach.max.y + group.position.y);
      return [{ part: ref, at: this.body.localToWorld(at), radius: Math.max(size.x, size.z) / 2 }];
    });
  }

  override grip(object: Object3D): string | null {
    return this.movers.find(({ group }) => group === object.parent)?.ref ?? null;
  }

  /** 差す部品は、いちばん近い横の面から、外へ開いている */
  override socket(part: string): Socket | null {
    const box = this.parts.find(({ ref }) => ref === part)?.box;
    if (!box) return null;
    const { min, max } = this.whole;
    const at = box.getCenter(new Vector3());
    const [near] = [
      { gap: box.min.x - min.x, out: new Vector3(-1, 0, 0), face: () => at.setX(min.x) },
      { gap: max.x - box.max.x, out: new Vector3(1, 0, 0), face: () => at.setX(max.x) },
      { gap: box.min.z - min.z, out: new Vector3(0, 0, -1), face: () => at.setZ(min.z) },
      { gap: max.z - box.max.z, out: new Vector3(0, 0, 1), face: () => at.setZ(max.z) },
    ].sort((a, b) => a.gap - b.gap);
    near.face();
    return { at: this.body.localToWorld(at), out: near.out.transformDirection(this.body.matrixWorld) };
  }

  override dip(part: string, on: boolean): void {
    for (const { ref, press, deep } of this.movers) if (ref === part) press.set(on ? -deep : 0);
  }

  override twist(part: string, at: number, turns: number): void {
    for (const mover of this.movers) {
      if (mover.ref !== part) continue;
      mover.turn.set((at / turns) * Math.PI * 2);
      if (!mover.dial) mover.group.add((mover.dial = dialOf(mover, turns)).mesh);
      mover.dial.left = DIAL.stays;
      mover.dial.show.set(1);
    }
  }

  override touch(object: Object3D, point: Vector3): boolean | string {
    if (this.open.to > 0.5) return this.partAt(object, point) ?? false;
    const index = this.outer.findIndex(({ group }) => group === object.parent);
    if (index < 0 || this.wired) return false;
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
    for (const light of this.lights) light.level = 0;
    for (const { press, turn, dial } of this.movers) {
      press.set(0, true);
      turn.set(0, true);
      dial?.show.set(0, true);
    }
  }

  private press(index: number): void {
    const mover = this.outer[index];
    if (!mover) return;
    mover.press.set(-mover.deep);
    this.after(0.13, () => mover.press.set(0));
  }

  update(dt: number): boolean {
    let live = this.base(dt);
    const open = this.open.x;
    this.board.position.y = this.rise * LIFT.board * open;
    this.lid.position.y = this.rise * LIFT.lid * open;
    this.panel.position.y = this.rise * LIFT.panel * open;
    for (const { group, press, turn, middle, layer, dial } of this.movers) {
      if (press.busy || turn.busy) live = true;
      if (dial) {
        if ((dial.left -= dt) < 0) dial.show.set(0);
        if (dial.show.to > 0 || dial.show.busy) live = true;
        dial.mesh.material.opacity = dial.show.step(dt) * 0.8;
        dial.mesh.material.color.setScalar(this.night > 0.5 ? 1 : 0);
        dial.mesh.visible = dial.show.x > 0.01;
      }
      group.position.y = this.rise * LIFT[layer] * open + press.step(dt);
      // 右回り（上から見て）は、y の軸では負
      group.rotation.y = -turn.step(dt);
      const [cos, sin] = [Math.cos(group.rotation.y), Math.sin(group.rotation.y)];
      group.position.x = middle.x - (middle.x * cos + middle.z * sin);
      group.position.z = middle.z - (middle.z * cos - middle.x * sin);
    }
    if (this.lamp.busy) live = true;
    this.lamp.step(dt);
    const wide = LIGHT_SIZE * (1 + (13 / 9) * this.night);
    // ふたが少し上がれば、光は、もう部品の所にある
    const bare = clamp(open * 3, 0, 1);
    for (const light of this.lights) {
      const { mesh, place, low } = light;
      const power = this.bright(light);
      place.position.y = 0.05 + (this.lidTop + this.lid.position.y) * (1 - bare) + (low + this.board.position.y) * bare;
      mesh.material.uniforms.k.value = power;
      mesh.material.uniforms.n.value = this.night;
      mesh.scale.set(wide, 1, wide);
      mesh.visible = power > 0.01;
    }
    const some = this.solid || this.mixed;
    // 閉じていても、穴から出ている部品（スイッチ、差し口）は見える
    for (const group of [this.base_, this.lid, this.board, this.panel, ...this.movers.map((mover) => mover.group), ...this.lights.map(({ place }) => place)]) group.visible = some;
    for (const group of this.soft) group.visible = !this.solid || this.mixed;
    return live;
  }
}
