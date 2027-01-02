// 置く場所。言った広さを、細い線の箱で見せる。台の真ん中に立ち、物の方が、この中を通る。

import { BoxGeometry, Color, Mesh, MeshBasicMaterial } from 'three';
import type { Space } from '../search';
import { Actor } from './actor';
import { Spring } from './spring';

/** 箱の向き（ラジアン）。中に入る物も、この向きにそろえる */
export const SQUARE = -0.5;
/** 線の太さ（px）と、手前の線と奥の線の濃さ */
const LINE = { width: 1.3, front: 0.46, back: 0.17 } as const;
const INK = { day: new Color(0x1d1d1f), night: new Color(0xf5f5f7) } as const;
/** これより広い場所は、箱で見せない（物が、小さくなり過ぎる。mm） */
const LARGEST = 400;
/** 横のまわりに空ける分 */
const SIDE = 1.16;
/** 見る高さ（TABLE.el、15 度）で、高さ、奥の分、手前の分が、縦に見える割合。手前は近いので、少し大きい */
const LEAN = { up: 0.97, back: 0.26, front: 0.31 } as const;

/** 12本の辺：のびる向き（0 幅、1 高さ、2 奥行き）と、どの側か */
const EDGES = [
  ...[-1, 1].flatMap((y) => [-1, 1].map((z) => [0, 0, y, z] as const)),
  ...[-1, 1].flatMap((x) => [-1, 1].map((z) => [1, x, 0, z] as const)),
  ...[-1, 1].flatMap((x) => [-1, 1].map((y) => [2, x, y, 0] as const)),
];

/** 写す広さと、真ん中に写る高さ（mm） */
interface Lens {
  span: number;
  at: number;
}
/** 真ん中から上と下に、物を置いてよい分（写す広さのうち） */
export interface Free {
  up: number;
  down: number;
}

const line = () => new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });

export class Nook extends Actor {
  /** 画面の 1px が、何 mm か */
  pixel = 0.3;
  private readonly front = line();
  private readonly back = line();
  private readonly edges: readonly Mesh[];
  /** 幅、高さ、奥行き。高さを言っていない時は 0（床の四角だけ） */
  private readonly sides = [new Spring(0, 90, 15), new Spring(0, 90, 15), new Spring(0, 90, 15)] as const;

  constructor() {
    super({ el: 15, span: 126, at: 31, yaw: SQUARE, top: 2 });
    const edge = new BoxGeometry(1, 1, 1);
    this.edges = EDGES.map(([, ...side]) => {
      // いちばん奥の下の角に集まる3本は、うすく
      const mesh = new Mesh(edge, side.includes(1) ? this.front : this.back);
      mesh.userData.noShadow = true;
      return mesh;
    });
    this.body.add(...this.edges);
    this.body.rotation.y = SQUARE;
    this.fade.set(0, true);
  }

  private get springs(): readonly Spring[] {
    return [this.fade, ...this.sides];
  }

  /** 開いている途中か、広さが変わっている途中か */
  get moving(): boolean {
    return this.springs.some(({ busy }) => busy);
  }

  /** 画面で見た幅（mm）。見せていない時は 0 */
  get across(): number {
    const [width, , depth] = this.sides;
    return this.fade.to * (width.to * Math.cos(SQUARE) + depth.to * Math.abs(Math.sin(SQUARE)));
  }

  /** この広さにする。null なら、消える */
  hold(space: Space | null, jump = false): void {
    const [width = Infinity, depth = Infinity, height = Infinity] = space ?? [];
    const sides = [width, Number.isFinite(height) ? height : 0, depth];
    const seen = Math.max(...sides) <= LARGEST;
    if (seen) {
      sides.forEach((side, index) => {
        // 出てくる時は、少し小さい所から開く
        if (this.fade.x < 0.02) this.sides[index].set(side * 0.8, true);
        this.sides[index].set(side, jump);
      });
    }
    this.fade.set(seen ? 1 : 0, jump);
  }

  /** 箱の全部が入る写し方。usual はふだんの写し方、free は画面で使ってよい分 */
  lens(usual: Lens, free: Free): Lens {
    if (!this.fade.to) return usual;
    const [width, height, depth] = this.sides.map(({ to }) => to);
    const reach = (width * Math.abs(Math.sin(SQUARE)) + depth * Math.cos(SQUARE)) / 2;
    const over = height * LEAN.up + reach * LEAN.back;
    const under = reach * LEAN.front;
    const span = Math.max(usual.span, this.across * SIDE, (over + under) / Math.max(0.2, free.up + free.down));
    // 台の面は、画面のふだんの所のまま。上か下がはみ出す時だけ、ずらす
    return { span, at: Math.max(over - free.up * span, Math.min((usual.at * span) / usual.span, free.down * span - under)) };
  }

  update(dt: number): boolean {
    const live = this.moving;
    for (const spring of this.springs) spring.step(dt);
    const size = this.sides.map(({ x }) => Math.max(0, x));
    const thick = this.pixel * LINE.width;
    const flat = size[1] < 0.5;
    this.body.visible = this.fade.x > 0.01;
    this.front.opacity = LINE.front * Math.min(1, this.fade.x);
    this.back.opacity = LINE.back * Math.min(1, this.fade.x);
    for (const { color } of [this.front, this.back]) color.lerpColors(INK.day, INK.night, this.night);
    EDGES.forEach(([axis, x, y, z], index) => {
      const edge = this.edges[index];
      edge.visible = !flat || (axis !== 1 && y < 0);
      edge.scale.setScalar(thick).setComponent(axis, size[axis] + thick);
      edge.position.set((x * size[0]) / 2, ((1 + y) * size[1]) / 2, (z * size[2]) / 2);
    });
    return live;
  }
}
