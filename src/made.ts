// 設計した物の一覧。Worker（道、共有の題と絵）と画面が、同じ一覧を読む。
// 名前の文は copy.ts の room.made.items、大きさと部品の数は made.data.ts、立体の形は room/shapes/。

export const MADE_SLUGS = ['keypad-4', 'keypad-knob', 'lamp', 'light-3'] as const;
export type MadeSlug = (typeof MADE_SLUGS)[number];

export interface MadeItem {
  slug: MadeSlug;
  /** 共有の絵（public/site/<cover>-1200.webp）。設計の道具が出した絵だけ */
  cover: 'macropad4' | 'knob' | 'lamp' | 'light3';
}

export const MADE: readonly MadeItem[] = [
  { slug: 'keypad-4', cover: 'macropad4' },
  { slug: 'keypad-knob', cover: 'knob' },
  { slug: 'lamp', cover: 'lamp' },
  { slug: 'light-3', cover: 'light3' },
];

export const madeOf = (slug: string): MadeItem | undefined => MADE.find((item) => item.slug === slug);
