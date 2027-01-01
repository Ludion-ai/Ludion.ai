// 作られた物の数（基板の大きさ、層、部品の数）。設計の道具の出力から作った数なので、手で書き換えない。
// 立体の形と、部品の名前は room/shapes/。

import type { MadeSlug } from './made';

export interface MadeFacts {
  /** 組み立てた立体の幅、奥行き、高さ（mm、キーやつまみを含む） */
  outer: [number, number, number];
  /** 基板の幅、奥行き、厚さ（mm）と、銅の層の数 */
  board: { w: number; h: number; t: number; layers: number };
  /** 基板に載る部品の数 */
  parts: number;
}

export const MADE_FACTS: Record<MadeSlug, MadeFacts> = {
  'keypad-4': {
    outer: [
      62.05,
      44.45,
      27.03
    ],
    board: {
      w: 58.1,
      h: 40.1,
      t: 1.6,
      layers: 2
    },
    parts: 33
  },
  'keypad-knob': {
    outer: [
      70.05,
      63.5,
      30.8
    ],
    board: {
      w: 66.1,
      h: 59.15,
      t: 1.6,
      layers: 2
    },
    parts: 34
  },
  lamp: {
    outer: [
      33.95,
      24.35,
      11.93
    ],
    board: {
      w: 30,
      h: 20,
      t: 1.6,
      layers: 2
    },
    parts: 5
  },
  'light-3': {
    outer: [
      47.95,
      24.35,
      11.93
    ],
    board: {
      w: 44,
      h: 20,
      t: 1.6,
      layers: 2
    },
    parts: 9
  }
};
