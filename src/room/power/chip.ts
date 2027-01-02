// チップ（RP2040）を、ブラウザの中で動かす。中に入れるのは、本物と同じプログラム。
// 命令を1つずつ進めて、時計も同じだけ進める。足（GPIO）の上げ下げは、外（回路）に知らせる。

import { GPIOPinState, type RP2040, Simulator } from 'rp2040js';
import { ROM_WORDS, romJob } from './rom';

/** しまう所に置く中身。at は、はじめからの位置 */
export interface Block {
  at: number;
  bytes: Uint8Array;
}

/** 足の、外から見た様子：低く出す、高く出す、ただ見ている、引き上げて見ている、引き下げて見ている、今のまま */
export const Pin = GPIOPinState;

/** 足の数 */
export const PINS = 30;

const START = 0x10000000;
/** 何回に1度、時間切れを見るか */
const LOOK = 4095;
const QUIET = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };

export class Chip {
  mcu!: RP2040;
  /** 止まった（どうにもならない所に来た） */
  dead = false;
  private clock!: Simulator['clock'];
  /** 1刻みの長さ（ナノ秒） */
  private tick = 8;
  /** 道具箱の仕事にかかる刻み */
  private extra = 0;
  private moved = true;
  private again = false;
  /** 作り直した時に、前の続きから数えるためのずれ（ナノ秒） */
  private past = 0;

  /** pins は、足の様子が変わった時に呼ばれる。made は、チップができた時（起き直した時も） */
  constructor(
    blocks: readonly Block[],
    private readonly pins: () => void,
    private readonly made: (mcu: RP2040) => void = () => {},
  ) {
    this.make((flash) => {
      for (const { at, bytes } of blocks) flash.set(bytes, at);
    });
  }

  /** 起きてからの時間（ナノ秒） */
  get nanos(): number {
    return this.past + this.clock.nanos;
  }

  private make(fill: (flash: Uint8Array) => void): void {
    const { rp2040, clock } = new Simulator();
    this.mcu = rp2040;
    this.clock = clock;
    rp2040.logger = QUIET;
    rp2040.loadBootrom(ROM_WORDS);
    fill(rp2040.flash);
    rp2040.core.PC = START;
    this.tick = 1e9 / rp2040.clkSys;
    rp2040.addClockListener((speed) => {
      this.tick = 1e9 / speed;
    });
    rp2040.onBreak = (code) => {
      const ticks = romJob(rp2040, code);
      if (ticks === null) this.dead = true;
      else this.extra += ticks;
    };
    const watch = rp2040.peripherals[0x40058] as unknown as { onWatchdogTrigger: () => void };
    watch.onWatchdogTrigger = () => {
      this.again = true;
    };
    for (const pin of rp2040.gpio)
      pin.addListener(() => {
        this.moved = true;
      });
    this.moved = true;
    this.made(rp2040);
  }

  /** 電源を入れ直したのと同じに、はじめから。しまった物は、残る */
  private restart(): void {
    const { flash } = this.mcu;
    this.past += this.clock.nanos;
    this.again = false;
    this.make((next) => next.set(flash));
  }

  /** 外から、足に電圧をかける */
  put(index: number, high: boolean): void {
    this.mcu.gpio[index].setInputValue(high);
  }

  /** until（ナノ秒）まで進める。go が false を返したら、途中で止める */
  run(until: number, go: () => boolean): void {
    for (let turn = 1; !this.dead && this.nanos < until; turn++) {
      if (this.moved) {
        this.moved = false;
        this.pins();
      }
      const { core } = this.mcu;
      if (core.waiting) {
        // 寝ている間は、次に起きる時まで、時計だけを進める
        const left = until - this.nanos;
        const next = this.clock.nanosToNextAlarm;
        this.clock.tick(next > 0 && next < left ? next : left);
      } else {
        const ticks = core.executeInstruction() + this.extra;
        this.extra = 0;
        this.clock.tick(ticks * this.tick);
      }
      if (this.again) this.restart();
      if ((turn & LOOK) === 0 && !go()) return;
    }
  }
}
