// 回路を、電気の法則だけで解く。部品の名前や種類は知らない。
// 線ごとの電圧を、「入った電流と出た電流が同じ」の式で求める。片方にだけ流れる物と、電圧で開く道は、向きが落ち着くまで解き直す。

import { Pin } from './chip';

/** 2本の線（a、b）の間の、1つの決まり。電流は a から b へ */
export type Law =
  /** 電圧に比べて流れる */
  | { law: 'ohm'; a: number; b: number; ohm: number }
  /** volts を越えたら、a から b へだけ流れる。light は、流れると光る部品の記号 */
  | { law: 'oneway'; a: number; b: number; volts: number; ohm: number; light?: string }
  /** 線 by が、b より volts 高ければ、つながる */
  | { law: 'gate'; by: number; a: number; b: number; volts: number; ohm: number }
  /** 手で動かすと、つながる（はじめは離れている） */
  | { law: 'contact'; a: number; b: number; ohm: number };

/** 線のつながり。線 0 は、地面（0 V） */
export interface Wiring {
  nets: number;
  /** 電圧の決まっている線（電源） */
  held: readonly (readonly [net: number, volts: number])[];
  laws: readonly Law[];
  /** チップの足と、つながる線 */
  pins: readonly (readonly [pin: number, net: number])[];
}

export interface Answer {
  /** 線ごとの電圧 */
  volts: Float64Array;
  /** 光る部品ごとの電流（アンペア）。laws に出てくる順 */
  lights: number[];
}

/** チップの足の中の、だいたいの抵抗：出す時、引き上げと引き下げ */
const DRIVE = 50;
const PULL = 60_000;
const HIGH = 3.3;
/** どこにもつながらない線が、宙に浮かないための、ごく細い道 */
const LEAK = 1e-9;
const TRIES = 24;
const KEEP = 400;

export class Circuit {
  private readonly place: Int32Array;
  private readonly free: number;
  private readonly fixed: Float64Array;
  private readonly known = new Map<string, Answer>();

  constructor(private readonly wiring: Wiring) {
    this.fixed = new Float64Array(wiring.nets).fill(Number.NaN);
    this.fixed[0] = 0;
    for (const [net, volts] of wiring.held) this.fixed[net] = volts;
    this.place = new Int32Array(wiring.nets).fill(-1);
    let free = 0;
    for (let net = 0; net < wiring.nets; net++) if (Number.isNaN(this.fixed[net])) this.place[net] = free++;
    this.free = free;
  }

  /** pins は足の様子（wiring.pins の順）、closed は contact ごとに、つながっているか（laws に出てくる順） */
  solve(pins: readonly number[], closed: readonly boolean[]): Answer {
    const key = `${pins.join('')}/${closed.map(Number).join('')}`;
    const before = this.known.get(key);
    if (before) return before;
    const answer = this.work(pins, closed);
    if (this.known.size >= KEEP) this.known.clear();
    this.known.set(key, answer);
    return answer;
  }

  private work(pins: readonly number[], closed: readonly boolean[]): Answer {
    const { wiring, place, fixed, free } = this;
    const { laws } = wiring;
    const open = laws.map(() => false);
    const width = free + 1;
    const grid = new Float64Array(free * width);
    const volts = Float64Array.from(fixed, (value) => (Number.isNaN(value) ? 0 : value));

    /** a と b を、1/ohm でつなぐ。push は、a から b へ押す電圧（片方だけの物の、越える分） */
    const join = (a: number, b: number, ohm: number, push = 0): void => {
      const g = 1 / ohm;
      for (const [from, to, sign] of [
        [a, b, 1],
        [b, a, -1],
      ]) {
        const row = place[from];
        if (row < 0) continue;
        grid[row * width + row] += g;
        const other = place[to];
        if (other >= 0) grid[row * width + other] -= g;
        else grid[row * width + free] += g * volts[to];
        grid[row * width + free] += sign * g * push;
      }
    };
    const pull = (net: number, level: number, ohm: number): void => {
      const row = place[net];
      if (row < 0) return;
      grid[row * width + row] += 1 / ohm;
      grid[row * width + free] += level / ohm;
    };

    for (let turn = 0; turn < TRIES; turn++) {
      grid.fill(0);
      for (let row = 0; row < free; row++) grid[row * width + row] = LEAK;
      let contact = 0;
      laws.forEach((law, index) => {
        if (law.law === 'ohm') join(law.a, law.b, law.ohm);
        else if (law.law === 'contact') {
          if (closed[contact++]) join(law.a, law.b, law.ohm);
        } else if (open[index]) join(law.a, law.b, law.ohm, law.law === 'oneway' ? law.volts : 0);
      });
      wiring.pins.forEach(([, net], index) => {
        const state = pins[index];
        if (state === Pin.Low || state === Pin.High) pull(net, state === Pin.High ? HIGH : 0, DRIVE);
        else if (state === Pin.InputPullUp || state === Pin.InputPullDown) pull(net, state === Pin.InputPullUp ? HIGH : 0, PULL);
      });
      this.reduce(grid, width);
      for (let net = 0; net < wiring.nets; net++) if (place[net] >= 0) volts[net] = grid[place[net] * width + free];
      let changed = false;
      laws.forEach((law, index) => {
        if (law.law !== 'oneway' && law.law !== 'gate') return;
        const now = law.law === 'oneway' ? volts[law.a] - volts[law.b] > law.volts : volts[law.by] - volts[law.b] > law.volts;
        if (now === open[index]) return;
        open[index] = now;
        changed = true;
      });
      if (!changed) break;
    }
    const lights: number[] = [];
    laws.forEach((law, index) => {
      if (law.law === 'oneway' && law.light !== undefined) lights.push(open[index] ? Math.max(0, (volts[law.a] - volts[law.b] - law.volts) / law.ohm) : 0);
    });
    return { volts, lights };
  }

  /** 連立の式を、上から順に消して解く。答えは、各行のいちばん右 */
  private reduce(grid: Float64Array, width: number): void {
    const { free } = this;
    for (let at = 0; at < free; at++) {
      let best = at;
      for (let row = at + 1; row < free; row++) if (Math.abs(grid[row * width + at]) > Math.abs(grid[best * width + at])) best = row;
      if (best !== at)
        for (let column = at; column < width; column++) {
          const kept = grid[at * width + column];
          grid[at * width + column] = grid[best * width + column];
          grid[best * width + column] = kept;
        }
      const head = grid[at * width + at];
      for (let column = at; column < width; column++) grid[at * width + column] /= head;
      for (let row = 0; row < free; row++) {
        const times = row === at ? 0 : grid[row * width + at];
        if (times === 0) continue;
        for (let column = at; column < width; column++) grid[row * width + column] -= times * grid[at * width + column];
      }
    }
  }
}
