/** ばね。値が目標へ、行き過ぎたり戻ったりしながら追いつく。k は強さ、c は止まりやすさ。 */
export class Spring {
  x: number;
  to: number;
  v = 0;
  k: number;
  c: number;

  constructor(x = 0, k = 150, c = 24) {
    this.x = x;
    this.to = x;
    this.k = k;
    this.c = c;
  }

  /** 目標を変える。jump なら、動かずにその値になる。 */
  set(to: number, jump = false): this {
    this.to = to;
    if (jump) {
      this.x = to;
      this.v = 0;
    }
    return this;
  }

  get busy(): boolean {
    return Math.abs(this.x - this.to) > 1e-3 || Math.abs(this.v) > 1e-3;
  }

  step(dt: number): number {
    if (!this.busy) {
      this.x = this.to;
      this.v = 0;
      return this.x;
    }
    // 細かく刻んで進める（描く間があいても、跳ねない）
    const count = Math.ceil(dt / 0.006);
    const h = dt / count;
    for (let n = 0; n < count; n += 1) {
      this.v += (this.k * (this.to - this.x) - this.c * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

export const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
