// 電気の通った物。中の回路と、チップの中のプログラムを、いっしょに動かす。
// 指で押す → 線がつながる → 電圧が変わる → チップの足に届く → プログラムが答える → 電流が流れる → 光る。
// どの物も、この順だけで動く。「押したら点く」とは、どこにも書いていない。

import { type Block, Chip } from './chip';
import { Circuit, type Wiring } from './circuit';
import { type Host, plug } from './usb';

/** 手で動かせる部品。contact は、wiring の中の contact の番号 */
export interface Hand {
  part: string;
  /** 押すと、つながる */
  push?: readonly number[];
  /** 右に回すと、first、then の順につながって、離れる。turns は、1周の刻み */
  turn?: { first: number; then: number; turns: number };
  /** つながる時に、ばたつく長さ（ミリ秒。部品の資料の、いちばん長い時） */
  bounce: number;
}

/** 物の中身 */
export interface Inside {
  wiring: Wiring;
  hands: readonly Hand[];
  /** チップに入っている物。チップのない物は、空 */
  flash: readonly Block[];
  /** 線を差す部品。なければ、差さずに動く物 */
  port?: string;
}

/** 光る部品の、目に見える明るさ（平均の電流、アンペア） */
export interface Glow {
  part: string;
  amps: number;
}

/** 目が、明るさの変わり目をならす長さ（ナノ秒） */
const EYE = 12e6;
/** ばたつき：つながる、離れる、…を、bounce の何割の所でくり返すか */
const CHATTER = [0, 0.08, 0.15, 0.3, 0.36];
/** 回す時の、1つの変わり目の間（ナノ秒） */
const STEP = 4e6;
/** 足が、高い、低いと読む電圧。間なら、前のまま */
const READ = { high: 2, low: 0.8 };

export class Live {
  private readonly circuit: Circuit;
  private readonly chip: Chip | null;
  private readonly closed: boolean[];
  private readonly pins: number[];
  private readonly high: boolean[];
  private readonly glows: (Glow & { now: number })[];
  /** これから起きる、つながる・離れる */
  private plan: { at: number; contact: number; closed: boolean }[] = [];
  /** チップのない物の時計 */
  private own = 0;
  private seen = 0;

  constructor(
    private readonly inside: Inside,
    host: Host,
  ) {
    const { wiring, flash } = inside;
    this.circuit = new Circuit(wiring);
    this.closed = wiring.laws.filter(({ law }) => law === 'contact').map(() => false);
    this.glows = wiring.laws.flatMap((law) => (law.law === 'oneway' && law.light !== undefined ? [{ part: law.light, amps: 0, now: 0 }] : []));
    this.high = wiring.pins.map(() => false);
    this.pins = wiring.pins.map(() => 2);
    this.chip = flash.length
      ? new Chip(
          flash,
          () => this.settle(),
          (mcu) => {
            // 起き直した時は、足がみな、はじめに戻る
            this.high.fill(false);
            plug(mcu, host);
          },
        )
      : null;
    this.settle();
  }

  /** 電気を通してからの時間（ナノ秒） */
  get nanos(): number {
    return this.chip?.nanos ?? this.own;
  }

  get dead(): boolean {
    return this.chip?.dead ?? false;
  }

  get lights(): readonly Glow[] {
    return this.glows;
  }

  /** 今の足の様子と、つながりから、回路を解いて、足と光に返す */
  private settle(): void {
    const { chip, pins, high, glows } = this;
    this.look();
    const { wiring } = this.inside;
    if (chip) wiring.pins.forEach(([pin], index) => (pins[index] = chip.mcu.gpio[pin].value));
    const { volts, lights } = this.circuit.solve(pins, this.closed);
    lights.forEach((amps, index) => (glows[index].now = amps));
    if (!chip) return;
    wiring.pins.forEach(([pin, net], index) => {
      const now = volts[net] > READ.high ? true : volts[net] < READ.low ? false : high[index];
      if (now === high[index]) return;
      high[index] = now;
      chip.put(pin, now);
    });
  }

  /** 前に見た時から今までの光を、目の中でならす */
  private look(): void {
    const now = this.nanos;
    const kept = Math.exp((this.seen - now) / EYE);
    this.seen = now;
    for (const glow of this.glows) glow.amps = glow.now + (glow.amps - glow.now) * kept;
  }

  private book(at: number, contact: number, closed: boolean): void {
    this.plan.push({ at, contact, closed });
    this.plan.sort((a, b) => a.at - b.at);
  }

  private hand(part: string): Hand | undefined {
    return this.inside.hands.find((hand) => hand.part === part);
  }

  /** 押す、離す */
  push(part: string, on: boolean): void {
    const hand = this.hand(part);
    const from = Math.max(this.nanos, this.last(hand?.push ?? []));
    for (const contact of hand?.push ?? []) CHATTER.forEach((share, index) => this.book(from + share * (hand?.bounce ?? 0) * 1e6, contact, index % 2 === 0 ? on : !on));
  }

  /** 回す。右が正、左が負。数は刻み */
  turn(part: string, clicks: number): void {
    const turn = this.hand(part)?.turn;
    if (!turn) return;
    const [one, two] = clicks > 0 ? [turn.first, turn.then] : [turn.then, turn.first];
    let at = Math.max(this.nanos, this.last([one, two]));
    for (let click = 0; click < Math.abs(clicks); click++)
      for (const [contact, closed] of [
        [one, true],
        [two, true],
        [one, false],
        [two, false],
      ] as const) {
        at += STEP;
        this.book(at, contact, closed);
      }
  }

  /** その接点の、いちばん先の予定 */
  private last(contacts: readonly number[]): number {
    return this.plan.reduce((late, { at, contact }) => (contacts.includes(contact) ? Math.max(late, at) : late), 0);
  }

  /** until（ナノ秒）まで進める。go が false を返したら、途中で止める */
  run(until: number, go: () => boolean): void {
    while (!this.dead && this.nanos < until) {
      const next = this.plan[0];
      const to = next && next.at < until ? next.at : until;
      if (this.chip) this.chip.run(to, go);
      else this.own = Math.max(this.own, to);
      if (this.nanos < to) break;
      while (this.plan.length && this.plan[0].at <= this.nanos) {
        const { contact, closed } = this.plan.shift() as (typeof this.plan)[number];
        this.closed[contact] = closed;
        this.settle();
      }
    }
    this.look();
  }
}
