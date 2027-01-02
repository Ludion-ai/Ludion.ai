// 舞台。白い台の上に、物が1つ。光、影、カメラ、ばね。単位は mm。y が上、z が手前。
// 描くのは、動いている間だけ。止まっていれば描かない（電池を使わない）。

import { DirectionalLight, type Intersection, Matrix4, NeutralToneMapping, type Object3D, PerspectiveCamera, Plane, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import type { Actor } from './actor';
import { ContactShadow } from './contact';
import { studioLight } from './light';
import { Spring } from './spring';

const FOV = 17;
/** 間があいても、1こまで進めるのは、ここまで（秒） */
const LONGEST_STEP = 0.05;
/** 描く点の数の上限（これより大きい画面では、少し粗くする） */
const MAX_PIXELS = 6e6;
/** 影の細かさ（1mm あたりの点の数） */
const SHADOW_DETAIL = 1.9;
/** こまの間。これより長いと、間に合っていない（ミリ秒）。1秒に 30 こま（電池を節約している iPhone など）は、間に合っている */
const LATE = 45;
/** 間に合う長さ。細かさは、ここを目ざして下げる */
const IN_TIME = 33;
/** 描き続けた時間を、これだけずつ測る（ミリ秒）。2度続けて間に合わなければ、下げる */
const WATCH = 1000;
/** これより長い間は、ほかの画面にいた時（ミリ秒）。初めから測り直す */
const AWAY = 3000;
/** いちばん粗い所 */
const COARSEST = 0.35;
/** 大きい絵を撮る時だけ、ここまで細かく描く（画面の 1px に、点がいくつか） */
const FINEST = 3.2;
/** まわりの明るさ、左上の光、うしろからの月明かり。昼と夜 */
const LIGHT = { around: [0.98, 0.05], key: [0.55, 0], moon: [0, 0.9] } as const;

/** 撮った絵の、ふちの消え方：真ん中から辺までを 1 とした遠さと、残る濃さ。物は、この内側に収まる */
const FADE = [[0.72, 1], [0.8, 0.84], [0.86, 0.5], [0.92, 0.16], [1, 0]] as const;

/** 影や明かりの輪が、四角く切れて見えないように、まわりを丸くにじませて消す */
function feather(pen: CanvasRenderingContext2D, side: number): void {
  const half = side / 2;
  const fade = pen.createRadialGradient(half, half, 0, half, half, half);
  for (const [far, ink] of FADE) fade.addColorStop(far, `rgb(0 0 0 / ${ink})`);
  pen.globalCompositeOperation = 'destination-in';
  pen.fillStyle = fade;
  pen.fillRect(0, 0, side, side);
}

/** 絵の撮り方 */
interface Shot {
  /** 影の濃さ */
  shade?: number;
  /** 夜の深さ */
  night?: number;
  /** ふつうより、上から見る分（度） */
  up?: number;
}

/** 画面のどこに、どの大きさで、どう写すか */
export interface Framing {
  /** 正方形の枠の真ん中（px） */
  cx?: number;
  cy?: number;
  /** 正方形の枠の一辺（px） */
  s?: number;
  /** カメラの高さ（度） */
  el?: number;
  /** 枠の一辺に写す広さ（mm） */
  span?: number;
  /** 見る高さ（mm） */
  at?: number;
}

type Key = keyof Framing;
const KEYS: readonly Key[] = ['cx', 'cy', 's', 'el', 'span', 'at'];

export class Stage {
  readonly canvas: HTMLCanvasElement;
  readonly actors = new Set<Actor>();
  readonly lens: Record<Key, Spring> = {
    cx: new Spring(0, 130, 22),
    cy: new Spring(0, 130, 22),
    s: new Spring(300, 130, 22),
    el: new Spring(14, 90, 19),
    span: new Spring(110, 90, 19),
    at: new Spring(30, 90, 19),
  };
  /** 1こまごとに呼ぶ。true を返すと描く */
  onTick: ((dt: number, time: number) => boolean) | null = null;
  onSize: (() => void) | null = null;
  width = 1;
  height = 1;
  time = 0;
  /** 次のこまで、必ず描く */
  dirty = true;
  /** 夜の深さ（0 昼、1 夜） */
  readonly night = new Spring(0, 16, 8);
  /** 一覧の絵を撮る時の、夜の深さ */
  still = 0;
  /** 見る人の頭が、横と上へ動いた分（度） */
  readonly side = new Spring(0, 42, 13);
  readonly up = new Spring(0, 42, 13);

  private readonly cam = new PerspectiveCamera(FOV, 1, 20, 3000);
  private readonly scene = new Scene();
  private readonly renderer: WebGLRenderer;
  private readonly shadow: ContactShadow;
  private readonly key = new DirectionalLight(0xffffff);
  private readonly moon = new DirectionalLight(0xbfd0ff);
  private readonly weight = new Spring(0.4, 40, 12);
  private readonly shift = new Matrix4();
  private readonly ray = new Raycaster();
  private readonly watcher: ResizeObserver;
  private last = 0;
  private frameId = 0;
  /** 細かさ（1 がいちばん細かい） */
  private fine = 1;
  /** 続けて描いているか。測っている時間と、その間のこまの数。続けて間に合わなかった回数 */
  private running = false;
  private watched = 0;
  private frames = 0;
  private slow = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.toneMapping = NeutralToneMapping;
    renderer.setClearColor(0, 0);
    this.renderer = renderer;
    this.scene.environment = studioLight(renderer);
    this.key.position.set(-60, 150, 70);
    this.moon.position.set(-90, 120, -130);
    this.shadow = new ContactShadow(620, 190, SHADOW_DETAIL);
    this.scene.add(this.key, this.moon, this.shadow.plane);
    this.lit(0);
    this.resize();
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(canvas);
    canvas.addEventListener('webglcontextrestored', this.restore);
    this.frameId = requestAnimationFrame(this.loop);
  }

  dispose(): void {
    cancelAnimationFrame(this.frameId);
    this.watcher.disconnect();
    this.canvas.removeEventListener('webglcontextrestored', this.restore);
    this.onTick = null;
    this.onSize = null;
    this.renderer.dispose();
  }

  /** 初めて映る時に止まらないように、材質を先に用意する */
  async warm(actor: Actor): Promise<void> {
    this.aim();
    await this.renderer.compileAsync(actor.group, this.cam, this.scene);
  }

  add(actor: Actor): void {
    if (this.actors.has(actor)) return;
    this.actors.add(actor);
    this.scene.add(actor.group);
    this.dirty = true;
  }

  remove(actor: Actor): void {
    if (!this.actors.delete(actor)) return;
    this.scene.remove(actor.group);
    this.dirty = true;
  }

  /** 台の上を、この役者たちだけにする */
  put(...list: readonly Actor[]): void {
    for (const actor of [...this.actors]) if (!list.includes(actor)) this.remove(actor);
    for (const actor of list) this.add(actor);
  }

  /** 昼から夜までの、明るさ */
  private lit(night: number): void {
    const mix = ([day, dark]: readonly [number, number]) => day + (dark - day) * night;
    this.scene.environmentIntensity = mix(LIGHT.around);
    this.key.intensity = mix(LIGHT.key);
    this.moon.intensity = mix(LIGHT.moon);
  }

  frame(framing: Framing, jump = false): void {
    for (const key of KEYS) {
      const value = framing[key];
      if (value === undefined || (!jump && value === this.lens[key].to)) continue;
      this.lens[key].set(value, jump);
      this.dirty = true;
    }
  }

  /** 画面の 1px が、台の何 mm か */
  get perPixel(): number {
    return this.lens.span.x / this.lens.s.x;
  }

  /** 画面の点（px）から、奥へのびる線 */
  private cast(x: number, y: number): void {
    this.aim();
    this.ray.setFromCamera(new Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.cam);
  }

  /** 画面の点（px）の下の、高さ height（mm）の面の上の所 */
  over(x: number, y: number, height: number): Vector3 | null {
    this.cast(x, y);
    return this.ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -height), new Vector3());
  }

  /** 世界の点が、画面のどこ（px）に写るか */
  seen(point: Vector3): { x: number; y: number } {
    this.aim();
    const { x, y } = point.clone().project(this.cam);
    return { x: ((x + 1) / 2) * this.width, y: ((1 - y) / 2) * this.height };
  }

  /** 画面の点（px）にある、いちばん手前の物 */
  hit(x: number, y: number, objects: Object3D[]): Intersection | undefined {
    this.cast(x, y);
    return this.ray.intersectObjects(objects, true).find(({ object }) => {
      for (let node: Object3D | null = object; node; node = node.parent) if (!node.visible) return false;
      return true;
    });
  }

  /** その物だけを、正方形の絵にする */
  snap(actor: Actor, pixels: number, { shade = 1, night = this.still, up = 0 }: Shot = {}): HTMLCanvasElement {
    const kept = KEYS.map((key) => this.lens[key].x);
    const head = [this.side.x, this.up.x] as const;
    this.side.x = this.up.x = 0;
    const seen = [...this.actors].map((other) => [other, other.group.visible] as const);
    const guest = !this.actors.has(actor);
    if (guest) this.scene.add(actor.group);
    for (const other of this.actors) other.group.visible = false;
    actor.group.visible = true;
    const x = actor.group.position.x;
    actor.group.position.x = 0;
    const usual = this.renderer.getPixelRatio();
    const room = Math.min(this.width, this.height);
    const ratio = Math.max(usual, Math.min(FINEST, pixels / room));
    if (ratio > usual) this.size(ratio);
    const side = Math.min(room, pixels / ratio);
    const { el, span, at } = actor.framing();
    const shot: Required<Framing> = { cx: side / 2, cy: side / 2, s: side, el: el + up, span, at };
    for (const key of KEYS) this.lens[key].x = shot[key];
    this.shadow.strength = shade;
    this.lit(night);
    this.draw();
    this.lit(this.night.x);
    const picture = document.createElement('canvas');
    picture.width = pixels;
    picture.height = pixels;
    const pen = picture.getContext('2d');
    if (pen) {
      pen.drawImage(this.canvas, 0, 0, side * ratio, side * ratio, 0, 0, pixels, pixels);
      feather(pen, pixels);
    }
    if (ratio > usual) this.size(usual);
    KEYS.forEach((key, index) => {
      this.lens[key].x = kept[index];
    });
    [this.side.x, this.up.x] = head;
    actor.group.position.x = x;
    if (guest) this.scene.remove(actor.group);
    for (const [other, visible] of seen) other.group.visible = visible;
    this.shadow.strength = this.weight.x;
    // 撮った絵を、画面に残さない
    this.draw();
    return picture;
  }

  private readonly restore = () => {
    this.scene.environment = studioLight(this.renderer);
    this.dirty = true;
  };

  private readonly loop = (now: number) => {
    this.frameId = requestAnimationFrame(this.loop);
    const gap = now - this.last;
    const dt = Math.min(LONGEST_STEP, gap / 1000 || 0.016);
    this.last = now;
    this.time += dt;
    let live = this.dirty;
    for (const key of KEYS) {
      if (this.lens[key].busy) live = true;
      this.lens[key].step(dt);
    }
    for (const spring of [this.night, this.side, this.up]) {
      if (spring.busy) live = true;
      spring.step(dt);
    }
    this.lit(this.night.x);
    for (const actor of this.actors) {
      actor.night = this.night.x;
      if (actor.update(dt, this.time)) live = true;
    }
    if (this.onTick?.(dt, this.time)) live = true;
    // 透けた物だけの時は、影も薄い
    this.weight.set([...this.actors].some((actor) => actor.solid && actor.group.visible) ? 1 : 0.24);
    if (this.weight.busy) live = true;
    this.shadow.strength = this.weight.step(dt);
    if (live && this.running) this.pace(gap);
    this.running = live;
    if (!live) return;
    this.dirty = false;
    this.draw();
  };

  /** 描くのが間に合わない端末では、細かさを下げて、なめらかさを保つ。読み始めの1度きりの遅れでは、下げない */
  private pace(gap: number): void {
    if (gap > AWAY) {
      this.watched = this.frames = this.slow = 0;
      return;
    }
    this.watched += gap;
    this.frames += 1;
    if (this.watched < WATCH) return;
    const mean = this.watched / this.frames;
    this.watched = this.frames = 0;
    this.slow = mean > LATE ? this.slow + 1 : 0;
    if (this.slow < 2 || this.fine === COARSEST) return;
    this.slow = 0;
    this.fine = Math.max(COARSEST, this.fine * Math.max(0.5, Math.sqrt(IN_TIME / mean)));
    this.shadow.detail = SHADOW_DETAIL * this.fine;
    this.sharpen();
  }

  private resize(): void {
    const width = this.canvas.clientWidth || 1;
    const height = this.canvas.clientHeight || 1;
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.sharpen();
    this.onSize?.();
  }

  /** 画面の 1px を、いくつの点で描くか */
  private sharpen(): void {
    const { width, height } = this;
    const dense = Math.max(window.devicePixelRatio || 1, Math.min(2, Math.sqrt(MAX_PIXELS / (width * height))));
    this.size(Math.min(2.5, dense) * this.fine);
    this.dirty = true;
  }

  private size(ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
  }

  private aim(): void {
    const { el, span, at, s, cx, cy } = this.lens;
    const angle = ((el.x + this.up.x) * Math.PI) / 180;
    const turn = (this.side.x * Math.PI) / 180;
    const distance = span.x / 2 / Math.tan((FOV * Math.PI) / 360);
    const flat = Math.cos(angle) * distance;
    this.cam.position.set(Math.sin(turn) * flat, at.x + Math.sin(angle) * distance, Math.cos(turn) * flat);
    this.cam.lookAt(0, at.x, 0);
    this.cam.updateMatrixWorld();
    this.cam.near = Math.max(10, distance - 400);
    this.cam.far = distance + 700;
    this.cam.updateProjectionMatrix();
    // 正方形の枠を、画面の好きな所へ動かす
    this.shift.set(s.x / this.width, 0, 0, (2 * cx.x) / this.width - 1, 0, s.x / this.height, 0, 1 - (2 * cy.x) / this.height, 0, 0, 1, 0, 0, 0, 0, 1);
    this.cam.projectionMatrix.premultiply(this.shift);
    this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
  }

  private draw(): void {
    this.aim();
    this.shadow.render(this.renderer, this.scene);
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0, 0);
    this.renderer.render(this.scene, this.cam);
  }
}
