// 指で、物の動かせる所を動かす：押す、押し続ける、回す。どの物でも同じ。
// 同じ手の動きを、姿（stage/actor.ts）と、中の電気（power/）の両方へ渡す。押した後に何が起きるかは、知らない。

import { feel } from './feel';
import type { Hand } from './power/live';
import type { Power } from './power/power';
import type { Actor, Grip } from './stage/actor';
import type { Stage } from './stage/stage';

/** 指を置いてから、押しこむまで（秒）。物の向きを変えようとして置いた指を、押したことにしないため */
const WAIT = 0.045;
/** 回せて、押せる所では、もう少し待つ */
const LONG_WAIT = 0.2;
/** 軽くたたいただけでも、これだけは押している（秒） */
const TAP = 0.09;
/** 押しこむ前に、これだけ動いたら、押すのではない。押しこんだ後に、これだけ離れたら、指が外れた（px） */
const MOVED = 6;
const SLIPPED = 20;
/** 指の太さ。ねらいが、これだけ外れても、届く（px）。マウスは、先がとがっている */
const THICK = { finger: 18, mouse: 5 } as const;
/** まっすぐなぞって回す時の、1刻みの長さ（px）。右か上へなぞると、右回り */
const STROKE = 13;
/** なぞる向きが、これだけ曲がったら、つまみのまわりを回している（ラジアン） */
const CURVED = 0.9;
/** 回すのが、次の刻みへ落ちる所（刻みのいくつ分か） */
const FALLS = 0.6;
/** マウスの輪で、1刻み回す長さ */
const NOTCH = 60;
/** 全部の所を試す時の、次へ移るまでと、全部にかける長さ（秒） */
const TRIAL = { gap: 0.9, long: 2 } as const;

const nearest = (turn: number): number => turn - Math.round(turn / (Math.PI * 2)) * Math.PI * 2;

interface Hold {
  grip: Grip;
  hand: Hand;
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  /** 押しこむまでの、残りの秒 */
  wait: number;
  /** 押しこんでいる秒。まだなら null */
  down: number | null;
  turning: boolean;
  /** なぞっている向きと、これまでに曲がった分 */
  way: number | null;
  curve: number;
  /** つまみのまわりを回している時の、前の向き */
  bearing: number | null;
}

/** つまみの向き。at は、刻みを 1 とした今の向き。click は、落ち着いている刻み */
interface Dial {
  at: number;
  click: number;
}

export class Hands {
  private readonly holds = new Map<number, Hold>();
  private readonly dials = new Map<string, Dial>();
  private later: { left: number; run: () => void }[] = [];
  private notch = 0;

  constructor(
    private readonly stage: Stage,
    private readonly actor: Actor,
    private readonly power: Power,
    /** 押した。回した（刻みの数、右が正） */
    private readonly told: { pushed: () => void; turned: (clicks: number) => void },
  ) {}

  /** 動かしている指があるか */
  get busy(): boolean {
    return this.holds.size > 0;
  }

  /** その点の下にある、動かせる所 */
  under(x: number, y: number, kind: string): { grip: Grip; hand: Hand } | null {
    // ふたを開けている間は、動かせない
    if (this.actor.open.to > 0.5) return null;
    const all = this.actor.grips().flatMap((grip) => {
      const hand = this.power.hand(grip.part);
      return hand ? [{ grip, hand }] : [];
    });
    const hit = this.stage.hit(x, y, [this.actor.body]);
    const part = hit && this.actor.grip(hit.object);
    const exact = all.find(({ grip }) => grip.part === part);
    if (exact) return exact;
    const thick = kind === 'mouse' ? THICK.mouse : THICK.finger;
    const near = all
      .map((one) => {
        const at = this.stage.seen(one.grip.at);
        return { one, far: Math.hypot(x - at.x, y - at.y), reach: one.grip.radius / this.stage.perPixel + thick };
      })
      .filter(({ far, reach }) => far < reach)
      .sort((a, b) => a.far - b.far);
    return near[0]?.one ?? null;
  }

  /** 指を置いた。動かせる所なら true */
  begin({ pointerId, pointerType, clientX: x, clientY: y }: PointerEvent): boolean {
    const found = this.under(x, y, pointerType);
    if (!found) return false;
    this.holds.set(pointerId, { ...found, x, y, lastX: x, lastY: y, wait: found.hand.turn ? LONG_WAIT : WAIT, down: null, turning: false, way: null, curve: 0, bearing: null });
    return true;
  }

  /** まだ押しこんでいない指を、全部手放す（2本の指で寄る手つきの、1本目だった） */
  giveUp(): [id: number, at: { x: number; y: number }][] {
    const waiting = [...this.holds].filter(([, { down, turning }]) => down === null && !turning);
    for (const [id] of waiting) this.holds.delete(id);
    return waiting.map(([id, { lastX: x, lastY: y }]) => [id, { x, y }]);
  }

  /** 指が動いた。held：まだ動かしている。free：外れた（物の向きを変える指になる）。null：ここの指ではない */
  move({ pointerId, clientX: x, clientY: y }: PointerEvent): 'held' | 'free' | null {
    const hold = this.holds.get(pointerId);
    if (!hold) return null;
    const moved = Math.hypot(x - hold.x, y - hold.y);
    if (hold.hand.turn) {
      if (!hold.turning && moved > MOVED) {
        hold.turning = true;
        this.release(hold);
      }
      if (hold.turning) this.stroke(hold, x, y);
      return 'held';
    }
    hold.lastX = x;
    hold.lastY = y;
    if (moved < (hold.down === null ? MOVED : SLIPPED)) return 'held';
    this.release(hold);
    this.holds.delete(pointerId);
    return 'free';
  }

  /** 指が離れた。ここの指だったら true */
  end({ pointerId, type }: PointerEvent): boolean {
    const hold = this.holds.get(pointerId);
    if (!hold) return false;
    this.holds.delete(pointerId);
    if (hold.turning) this.rest(hold);
    else if (hold.down !== null) this.release(hold);
    else if (type === 'pointerup') this.tap(hold.grip.part);
    return true;
  }

  /** マウスの輪。つまみの上なら true */
  wheel({ clientX, clientY, deltaY }: WheelEvent): boolean {
    const found = this.under(clientX, clientY, 'mouse');
    if (!found?.hand.turn) return false;
    this.notch -= deltaY;
    const clicks = Math.trunc(this.notch / NOTCH);
    this.notch -= clicks * NOTCH;
    if (clicks !== 0) this.step(found.grip.part, clicks);
    return true;
  }

  /** 1度、押して離す */
  tap(part: string): void {
    const hand = this.power.hand(part);
    if (!hand?.push) return;
    this.push(part, true);
    this.later.push({ left: TAP, run: () => this.push(part, false) });
  }

  /** つまみを、刻みの数だけ回す */
  step(part: string, clicks: number): void {
    const dial = this.dial(part);
    this.spin(part, dial.click + clicks - dial.at);
    this.rest({ grip: { part } });
  }

  /** 動かせる所を、端から順に、2度ずつ動かす（点いた物が、消えるのも見る） */
  trial(): void {
    const once = this.power.hands.flatMap(({ part, push, turn }) => [...(turn ? [() => this.step(part, 1), () => this.step(part, 1)] : []), ...(push ? [() => this.tap(part)] : [])]);
    const moves = [...once, ...once];
    const gap = Math.min(TRIAL.gap, TRIAL.long / moves.length);
    moves.forEach((run, index) => this.later.push({ left: index * gap, run }));
  }

  tick(dt: number): void {
    for (const hold of this.holds.values()) {
      if (hold.turning || !hold.hand.push) continue;
      if (hold.down !== null) hold.down += dt;
      else if ((hold.wait -= dt) <= 0) {
        hold.down = 0;
        this.push(hold.grip.part, true);
      }
    }
    for (const job of this.later) job.left -= dt;
    const due = this.later.filter(({ left }) => left <= 0);
    this.later = this.later.filter(({ left }) => left > 0);
    for (const { run } of due) run();
  }

  /** 動いている途中か（こまを進め続けるか） */
  get live(): boolean {
    return this.holds.size > 0 || this.later.length > 0;
  }

  private push(part: string, on: boolean): void {
    this.actor.dip(part, on);
    this.power.push(part, on);
    this.stage.dirty = true;
    if (!on) return;
    feel('press');
    this.told.pushed();
  }

  /** 押しこんでいたら、離す。軽くたたいただけなら、少し後で */
  private release(hold: Hold): void {
    const { down } = hold;
    hold.down = null;
    if (down === null) return;
    const { part } = hold.grip;
    if (down >= TAP) this.push(part, false);
    else this.later.push({ left: TAP - down, run: () => this.push(part, false) });
  }

  private dial(part: string): Dial {
    let dial = this.dials.get(part);
    if (!dial) this.dials.set(part, (dial = { at: 0, click: 0 }));
    return dial;
  }

  /** なぞった分だけ、回す。はじめは、まっすぐなぞる物として、右か上を右回りにする。曲がってきたら、つまみのまわりを回す */
  private stroke(hold: Hold, x: number, y: number): void {
    const [dx, dy] = [x - hold.lastX, y - hold.lastY];
    const far = Math.hypot(dx, dy);
    if (far < 2) return;
    hold.lastX = x;
    hold.lastY = y;
    const { grip, hand } = hold;
    const turns = hand.turn?.turns ?? 1;
    const way = Math.atan2(dy, dx);
    if (hold.way !== null) hold.curve = hold.curve * 0.97 + nearest(way - hold.way);
    hold.way = way;
    const at = this.stage.over(x, y, grip.at.y);
    const bearing = at && Math.atan2(at.z - grip.at.z, at.x - grip.at.x);
    const last = hold.bearing;
    if (last !== null || Math.abs(hold.curve) > CURVED) {
      hold.bearing = bearing;
      if (bearing !== null && last !== null) this.spin(grip.part, (nearest(bearing - last) / (Math.PI * 2)) * turns);
    } else this.spin(grip.part, (Math.abs(dx) > Math.abs(dy) ? dx : -dy) / STROKE);
  }

  /** 刻みを 1 として、回す。落ちた刻みの分だけ、電気の側へ伝える */
  private spin(part: string, by: number): void {
    const dial = this.dial(part);
    dial.at += by;
    const before = dial.click;
    while (Math.abs(dial.at - dial.click) > FALLS) dial.click += Math.sign(dial.at - dial.click);
    if (dial.click !== before) {
      this.power.turn(part, dial.click - before);
      feel('tick');
      this.told.turned(dial.click - before);
    }
    this.face(part, dial.click + (dial.at - dial.click) * 0.5);
  }

  /** 手を離したら、刻みに落ち着く */
  private rest({ grip: { part } }: { grip: Pick<Grip, 'part'> }): void {
    const dial = this.dial(part);
    dial.at = dial.click;
    this.face(part, dial.click);
  }

  private face(part: string, at: number): void {
    this.actor.twist(part, at, this.power.hand(part)?.turn?.turns ?? 1);
    this.stage.dirty = true;
  }
}
