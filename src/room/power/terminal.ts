// 差した先のパソコンの、文字だけの画面（端末）。届いたキーに、ふつうのパソコンと同じように答える。どの物から届いても、同じ。

import { type Key, readKey } from './keys';
import type { Stroke } from './usb';

/** 押し続けた時に、くり返し始めるまでと、そのあとの間（秒） */
const REPEAT = { first: 0.42, next: 0.09 } as const;
/** 字にならないキーの名前を、見せておく秒 */
const NOTE_STAYS = 1.5;
/** 音量の段の数と、はじめの段 */
const VOLUME = { most: 16, start: 8 } as const;
/** 残しておく行の数 */
const KEPT = 40;

/** 少しの間だけ見せる物。level（0〜1）があれば、音量 */
export interface Note {
  text: string;
  level?: number;
}

export class Terminal {
  rows: string[] = [''];
  note: Note | null = null;
  /** 前に描いてから、変わったか */
  changed = true;
  private held: { stroke: Stroke; left: number } | null = null;
  private stays = 0;
  private volume: number = VOLUME.start;
  private mute = false;

  /** キーが、押された、離された。最後に押したキーだけが、くり返す */
  hear(stroke: Stroke): void {
    if (stroke.down) {
      this.held = { stroke, left: REPEAT.first };
      this.take(stroke);
    } else if (this.held?.stroke.usage === stroke.usage && this.held.stroke.page === stroke.page) this.held = null;
  }

  tick(dt: number): void {
    const { held } = this;
    if (held) for (held.left -= dt; held.left <= 0; held.left += REPEAT.next) this.take(held.stroke);
    if (this.note && (this.stays -= dt) <= 0) {
      this.note = null;
      this.changed = true;
    }
  }

  private take(stroke: Stroke): void {
    const key = readKey(stroke);
    if (!key) return;
    this.changed = true;
    this.note = this.type(key);
    this.stays = NOTE_STAYS;
    this.rows = this.rows.slice(-KEPT);
  }

  /** 打つ。字にならないキーなら、少しの間だけ見せる物を返す */
  private type({ text, letter }: Key): Note | null {
    const { rows } = this;
    const last = rows.length - 1;
    const control = /^Ctrl \+ ([A-Z])$/.exec(text)?.[1];
    if (letter) rows[last] += text;
    else if (text === 'Enter') rows.push('');
    else if (text === 'Backspace') {
      if (rows[last] === '' && last > 0) rows.pop();
      else rows[last] = rows[last].slice(0, -1);
    } else if (control) {
      // 端末では、Ctrl を押しながらの字は ^ を付けて出る。^C は、その行をやめて、次の行へ
      rows[last] += `^${control}`;
      if (control === 'C') rows.push('');
    } else if (text === 'Vol +' || text === 'Vol −') {
      this.mute = false;
      this.volume = Math.min(VOLUME.most, Math.max(0, this.volume + (text === 'Vol +' ? 1 : -1)));
      return { text, level: this.volume / VOLUME.most };
    } else if (text === 'Mute') {
      this.mute = !this.mute;
      return { text, level: this.mute ? 0 : this.volume / VOLUME.most };
    } else return { text };
    return null;
  }
}
