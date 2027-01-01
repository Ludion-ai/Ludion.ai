// ものさし。指で動かす値と、はじきの速さ、端へ吸いつく動き。描くのは components/RulerBar.tsx。

import { clamp, Spring } from './stage/spring';
import type { Ruler } from './thing';

/** はじいた時に、この先まで進む（ミリ秒分） */
const THROW = 170;
/** 端まで、あとこの割合なら、端まで行く */
const PULL = 0.16;

export class RulerControl {
  spec: Ruler | null = null;
  /** さわったか（さわるまでは、文を変えない） */
  touched = false;
  held = false;
  /** 目盛り1つの幅（px） */
  pitch = 1;
  /** 値が変わるたびに呼ぶ。seen は、ゆれも入れた、見せている値 */
  onChange: ((value: number, seen: number) => void) | null = null;
  /** 手で動かした値が、決まった */
  onRest: (() => void) | null = null;
  /** 画面に描く（components/RulerBar.tsx が置く） */
  onDraw: (() => void) | null = null;
  private readonly spring = new Spring(0, 130, 21);
  /** さわられるまでの、小さなゆれ。動かせることを見せるだけで、値は変えない */
  private readonly sway = new Spring(0, 130, 21);
  private idle = 0;
  private from = 0;
  /** 手で動かして、まだ onRest を呼んでいない */
  private fresh = false;

  /** wide：いちど端から縮めて見せる */
  start(spec: Ruler, value: number, { wide = false, scale = 1 }: { wide?: boolean; scale?: number } = {}): void {
    this.spec = spec;
    this.pitch = spec.pitch * scale;
    this.spring.set(wide ? spec.to : value, true);
    this.spring.to = value;
    this.sway.set(0, true);
    this.idle = 0;
    this.touched = false;
    this.held = false;
    this.fresh = false;
    this.onDraw?.();
  }

  stop(): void {
    this.spec = null;
    this.held = false;
  }

  /** 今の値 */
  get value(): number {
    return this.spec ? clamp(this.spring.x, this.spec.from, this.spec.to) : 0;
  }

  /** 帯を動かす量（px） */
  get offset(): number {
    return this.spec ? (-(this.spring.x + this.sway.x - this.spec.from) / this.spec.step) * this.pitch : 0;
  }

  grab(): void {
    this.held = true;
    this.from = this.spring.x;
  }

  /** 指が dx（px）動いた */
  drag(dx: number): void {
    const { spec } = this;
    if (!spec || !this.held) return;
    this.touched = true;
    this.fresh = true;
    let value = this.from - (dx / this.pitch) * spec.step;
    if (value < spec.from) value = spec.from - (spec.from - value) * 0.22;
    this.spring.set(Math.min(value, spec.to), true);
    this.changed();
  }

  /** 指を離した。speed は px / ミリ秒 */
  release(speed: number): void {
    const { spec } = this;
    this.held = false;
    if (!spec || !this.touched) return;
    let value = this.spring.x - ((speed * THROW) / this.pitch) * spec.step;
    if (value > spec.to - (spec.to - spec.from) * PULL) value = spec.to;
    this.to(Math.round((value - spec.from) / spec.step) * spec.step + spec.from);
  }

  /** 目盛りを押した。針から dx（px）の所へ */
  tap(dx: number): void {
    this.held = false;
    if (this.spec && Math.abs(dx) > 12) this.to(this.spring.x + this.sway.x + (dx / this.pitch) * this.spec.step);
  }

  /** キーで、目盛り count つ分 */
  nudge(count: number): void {
    if (this.spec) this.to(this.spring.to + this.spec.step * count);
  }

  toEnd(end: 'from' | 'to'): void {
    if (this.spec) this.to(this.spec[end]);
  }

  /** まだ動いている途中でも、行き先の値に決める（送る前に呼ぶ。途中の値を送らないように） */
  finish(): void {
    if (!this.spec || this.held) return;
    if (this.spring.busy) {
      this.spring.set(this.spring.to, true);
      this.changed();
    }
    this.rest();
  }

  /** 1こま。calm：自分からは動かさない。端（作れる所）に着いたら true */
  tick(dt: number, calm: boolean): boolean {
    const { spec, spring, sway } = this;
    if (!spec) return false;
    this.idle += dt;
    // さわられるまで、ときどき少しゆれて、動かせることを見せる
    const swing = !this.touched && !this.held && !calm && this.idle > 1.3 && this.idle % 5 < 2.5 ? Math.max(0, Math.sin((this.idle - 1.3) * 2.6)) : 0;
    sway.to = spec.step * 0.9 * swing;
    const moving = !this.held && spring.busy;
    if (moving || sway.busy) {
      if (moving) spring.step(dt);
      sway.step(dt);
      this.changed();
    }
    if (!this.held && !spring.busy) this.rest();
    return this.touched && spring.x >= spec.to - (spec.to - spec.from) * 0.012;
  }

  private to(value: number): void {
    const { spec } = this;
    if (!spec) return;
    this.touched = true;
    this.fresh = true;
    this.spring.set(clamp(value, spec.from, spec.to + 0.001));
  }

  private rest(): void {
    if (!this.fresh) return;
    this.fresh = false;
    this.onRest?.();
  }

  private changed(): void {
    const { spec, value } = this;
    if (spec) this.onChange?.(value, clamp(value + this.sway.x, spec.from, spec.to));
    this.onDraw?.();
  }
}
