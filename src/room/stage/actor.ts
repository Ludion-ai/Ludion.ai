// 役者の土台。舞台に立つ物は、みな同じ動かし方をする：透ける、本物になる、ひらく、回る。
// 物ごとに違う動き（飛ぶ、転がる、光る）は、それぞれの役者の中にだけある。部屋（theatre.ts）は、どんな物かを知らない。

import { type Color as Paint, Color, Group, Mesh, type Object3D, PlaneGeometry, ShaderMaterial, type Vector3 } from 'three';
import type { Uniforms } from './materials';
import { clamp, Spring } from './spring';

/** その物の写し方（mm、度） */
export interface View {
  /** カメラの高さ、写す広さ、見る高さ */
  el: number;
  span: number;
  at: number;
  /** はじめの向き（ラジアン） */
  yaw: number;
  /** いちばん上の高さ */
  top: number;
  /** ひらいた時の、写す広さ、見る高さ、いちばん上 */
  open: number;
  openAt: number;
  openTop: number;
}

/** 手で動かせる所 */
export interface Grip {
  /** 動かす部品の記号 */
  part: string;
  /** 上の面の真ん中（世界の座標）と、その半径（mm） */
  at: Vector3;
  radius: number;
}

/** 線を差す口。入れ物の外側の、差す所と、線の出る向き（世界の座標） */
export interface Socket {
  at: Vector3;
  out: Vector3;
}

/** まっさらな姿の、色の濃さ、動く速さ、大きさのつまみ */
export interface Start {
  tone?: number;
  pace?: number;
  value?: number;
}

interface Sweep {
  from: number;
  to: number;
  then: number;
  time: number;
  length: number;
}

/** ここから下が本物、の高さ。全部が透けた形の時と、全部が本物の時 */
const NONE = -50;
const ALL = 400;

const colorGap = (a: Color, b: Color): number => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);

/** 暗い所で光を見た時の、目の中のにじみ。いつもカメラの方を向く。光の向き（to）が裏になると、消える */
const GLARE = {
  vertexShader: `varying vec2 u; varying float face; uniform vec3 to; uniform float size;
    void main() {
      u = uv * 2. - 1.; vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.);
      face = smoothstep(-.05, .4, dot(normalize(normalMatrix * to), normalize(-mv.xyz)));
      gl_Position = projectionMatrix * (mv + vec4(u * size, 0., 0.));
    }`,
  fragmentShader: `varying vec2 u; varying float face; uniform vec3 c; uniform float k;
    void main() {
      float r = length(u), a = .34 * exp(-r * 13.) + .17 * exp(-r * 4.6);
      a *= smoothstep(1., .5, r) * k * face;
      // 8 ビットの段が見えないように、ほんの少し散らす
      a += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
      gl_FragColor = vec4(mix(c, vec3(1.), .5 * exp(-r * 16.)), clamp(a, 0., 1.));
      #include <colorspace_fragment>
    }`,
};

interface Glare {
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  power: () => number;
}

export abstract class Actor {
  readonly view: View;
  readonly group = new Group();
  readonly body = new Group();
  readonly uniforms: Uniforms;
  readonly yaw: Spring;
  readonly open = new Spring(0, 26, 10);
  readonly fade = new Spring(1, 46, 13);
  readonly tone = new Color(1, 1, 1);
  readonly toneTo = new Color(1, 1, 1);
  /** 本物か、透けた形か */
  solid = false;
  /** 動く速さ（1 がふつう） */
  pace = 1;
  /** 夜の深さ（0 昼、1 夜）。舞台が決める */
  night = 0;
  /** 中に本物の回路とプログラムがあるか。光るかどうかは、その電気だけが決める（glow では光らない） */
  wired = false;
  protected time = 0;
  private readonly glares: Glare[] = [];
  private cut = NONE;
  private sweep: Sweep | null = null;
  private held = false;
  private scanning: number | null = null;
  private scans = 0;
  private jobs: { time: number; run: () => void }[] = [];

  constructor(view: Partial<View> & Pick<View, 'el' | 'span' | 'at' | 'top'>) {
    this.view = { yaw: 0, open: view.span, openAt: view.at, openTop: view.top, ...view };
    this.uniforms = {
      uCut: { value: NONE },
      uGlow: { value: 0 },
      uGhost: { value: 1 },
      uTime: { value: 0 },
      uScan: { value: -99 },
      uBand: { value: clamp(this.view.top * 0.16, 1.6, 7) },
      uNight: { value: 0 },
    };
    this.yaw = new Spring(this.view.yaw, 90, 17);
    this.group.add(this.body);
  }

  /** 1こま進める。描き直しが要るなら true */
  abstract update(dt: number, time: number): boolean;

  // ---- 物ごとに違う動き。持たない物では、何もしない

  /** 大きさのつまみ */
  fit(_value: number): void {}
  /** 足りない所を、色で見せる */
  lack(_on: boolean, _jump = false): void {}
  /** 目、明かり。動いている印 */
  glow(_on: boolean, _jump = false): void {}
  /**
   * 動きの名前。知らない名前では、何もしない。
   * どの役者にも頼む名前：test（動くか試す）、hello（届いて、初めて会う）、live（手元で、もう動いている）、rest（おとなしくする）
   */
  play(_name: string): void {}
  /** 見る先（枠の真ん中から、-1〜1。下が正） */
  glance(_x: number, _y: number): void {}
  /** 言葉を聞いている */
  attend(_on: boolean): void {}
  /** 指が触れた。その物の中で受けたら true。中の部品に触ったら、その記号 */
  touch(_object: Object3D, _point: Vector3): boolean | string {
    return false;
  }
  /** 手で動かせる所の全部 */
  grips(): readonly Grip[] {
    return [];
  }
  /** そこにある、手で動かせる部品の記号 */
  grip(_object: Object3D): string | null {
    return null;
  }
  /** 手で動かせる所を、押しこむ、離す */
  dip(_part: string, _on: boolean): void {}
  /** 手で動かせる所を、回す。at は、はじめから右へ何刻み回したか、turns は、1周の刻みの数 */
  twist(_part: string, _at: number, _turns: number): void {}
  /** その部品に線を差す口。なければ null */
  socket(_part: string): Socket | null {
    return null;
  }
  /** 光る部品の明るさ（0〜1）。中に電気が通っている物（wired）だけ */
  lit(_part: string, _level: number): void {}
  /** 絵に撮る。動きの途中の顔（まばたきなど）が写る物は、ここで整えてから撮り、後で戻す */
  photo(shoot: () => void): void {
    shoot();
  }
  /** 途中の動きを、全部やめる */
  protected still(): void {}

  /** 夜に、まわりへにじむ光を置く。to は光の出る向き、size は広がり（mm）、power は今の強さ（0〜1） */
  protected shine(parent: Object3D, at: Vector3, to: Vector3, color: Paint, size: number, power: () => number): void {
    const mesh = new Mesh(
      new PlaneGeometry(1, 1),
      new ShaderMaterial({ ...GLARE, uniforms: { to: { value: to }, c: { value: color }, size: { value: size }, k: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
    );
    mesh.position.copy(at);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.raycast = () => undefined;
    mesh.renderOrder = 40;
    mesh.userData.noShadow = true;
    parent.add(mesh);
    this.glares.push({ mesh, power });
  }

  /** time 秒の後に、する */
  protected after(time: number, run: () => void): void {
    this.jobs.push({ time, run });
  }

  /** 後でする事を、全部やめる */
  protected forget(): void {
    this.jobs = [];
  }

  /** 今の姿の写し方 */
  framing(): { el: number; span: number; at: number } {
    const { view } = this;
    return this.open.to > 0.5 ? { el: view.el, span: view.open, at: view.openAt } : { el: view.el, span: view.span, at: view.at };
  }

  /** 本物と透けた形の、両方が見えているか */
  get mixed(): boolean {
    return this.sweep !== null || this.held;
  }

  /** まっさらな、透けた姿に戻す */
  reset({ tone = 1, pace = 1, value = 0 }: Start = {}): void {
    this.forget();
    this.still();
    this.scanning = null;
    this.scans = 0;
    this.uniforms.uScan.value = -99;
    this.hinge().set(0, true);
    this.fade.set(1, true);
    this.yaw.set(this.view.yaw, true);
    this.group.position.set(0, 0, 0);
    this.group.visible = true;
    this.tone.setScalar(tone);
    this.toneTo.setScalar(tone);
    this.pace = pace;
    this.setSolid(false, { jump: true });
    this.fit(value);
  }

  /** ひらく、とじるの、速さを決める */
  hinge(k = 26, c = 10): Spring {
    this.open.k = k;
    this.open.c = c;
    return this.open;
  }

  /** 本物にする（下から上へ）。false なら、透けた形に戻す */
  setSolid(solid: boolean, { jump = false, length = 1.25 }: { jump?: boolean; length?: number } = {}): void {
    this.solid = solid;
    this.held = false;
    if (jump) {
      this.cut = solid ? ALL : NONE;
      this.sweep = null;
      this.uniforms.uGlow.value = 0;
      return;
    }
    const top = this.open.to > 0.5 ? this.view.openTop : this.view.top;
    this.sweep = solid ? { from: clamp(this.cut, -8, top), to: top + 12, then: ALL, time: 0, length } : { from: Math.min(this.cut, top + 8), to: NONE, then: NONE, time: 0, length: 0.5 };
  }

  /** 途中の姿：下から share（0〜1）までが本物 */
  half(share: number): void {
    this.solid = true;
    this.sweep = null;
    this.held = true;
    this.cut = this.view.top * share;
    this.uniforms.uGlow.value = 0.9;
  }

  /** 光の線で、下から上へなぞって確かめる */
  scan(again = 0): void {
    this.scanning = 0;
    this.scans = again;
  }

  /** どの役者にも共通の動き */
  protected base(dt: number): boolean {
    let live = !this.solid || this.jobs.length > 0;
    this.time += dt;
    for (const job of this.jobs) job.time -= dt;
    const due = this.jobs.filter(({ time }) => time <= 0);
    this.jobs = this.jobs.filter(({ time }) => time > 0);
    for (const { run } of due) run();
    for (const { mesh, power } of this.glares) {
      const k = this.night * power();
      mesh.visible = k > 0.01;
      mesh.material.uniforms.k.value = k;
    }
    const { uniforms, sweep } = this;
    uniforms.uTime.value = this.time;
    uniforms.uNight.value = this.night;
    if (sweep) {
      sweep.time += dt / sweep.length;
      const u = Math.min(1, sweep.time);
      this.cut = sweep.from + (sweep.to - sweep.from) * u * u * (3 - 2 * u);
      uniforms.uGlow.value = Math.min(1, u * 8, (1 - u) * 8);
      if (u >= 1) {
        this.cut = sweep.then;
        this.sweep = null;
      }
      live = true;
    }
    uniforms.uCut.value = this.cut;
    if (this.fade.busy) live = true;
    uniforms.uGhost.value = Math.max(0, this.fade.step(dt));
    if (this.scanning !== null) {
      this.scanning += dt / 1.5;
      uniforms.uScan.value = -12 + (this.view.top + 24) * this.scanning;
      if (this.scanning > 1) {
        this.scanning = this.scans > 0 ? 0 : null;
        this.scans -= 1;
        if (this.scanning === null) uniforms.uScan.value = -99;
      }
      live = true;
    }
    if (this.yaw.busy) live = true;
    this.body.rotation.y = this.yaw.step(dt);
    if (this.open.busy) live = true;
    this.open.step(dt);
    if (colorGap(this.tone, this.toneTo) > 0.003) {
      this.tone.lerp(this.toneTo, 1 - Math.exp(-dt * 5));
      live = true;
    }
    return live;
  }
}
