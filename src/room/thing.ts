// 部屋の中の「物」。頼んだ物、作られた物、商品を、みな同じ形で持つ。ここに、物の種類は書かない。

import type { Inside } from './power/live';
import type { Actor } from './stage/actor';
import type { Size } from './stage/box';

/**
 * 物の、今の姿。エンジンの答えは3つだけ：成り立つ（ok）、足りない（lack）、計算できない（none）。
 * その前が設計の途中（think、shape、check）、その後が作る途中と届いた後。
 */
export type Phase =
  /** 言葉だけ。まだ送っていない */
  | 'draft'
  /** 受け取った。まだ形がない */
  | 'asked'
  | 'think'
  | 'shape'
  | 'check'
  | 'none'
  | 'lack'
  | 'ok'
  | 'parts'
  | 'build'
  | 'test'
  | 'ship'
  /** 届いた箱。ふたを開けられる */
  | 'box'
  /** 手元にある */
  | 'here'
  /** 作っている（途中の様子が分からない物） */
  | 'work'
  /** 送った（届いたかは分からない） */
  | 'sent'
  /** 見せている（作られた物、商品、ほかの人の物） */
  | 'shown';

/** 立体の形。同じ key の形は、1回だけ読む */
export interface Shape {
  key: string;
  load: () => Promise<Actor>;
  /** 中の回路とプログラム。あれば、電気が通って、手で動かせる（power/） */
  inside?: () => Promise<Inside>;
}

/** はじめの画面に浮かぶ例。言葉と、形 */
export interface Idea {
  words: string;
  shape: Shape;
}

/** 大きさや値段のつまみ。右の端（to）が、行き先 */
export interface Ruler {
  from: number;
  to: number;
  step: number;
  /** 目盛り1つの幅（px） */
  pitch: number;
  label: string;
  show: (value: number) => string;
  /** 右の端に置く字（作れる、など）。端まで行くと、次の段へ進む */
  goal?: string;
}

/** 1度に言う文。大きい文と、小さい文 */
export interface Lines {
  big: string;
  sub: string;
}

/** 部屋の下に出す物。つまみ、押す所、その両方 */
export interface Act {
  ruler?: Ruler;
  key?: { label: string; note: string; busy?: boolean; press: () => void };
}

/** 言葉の欄 */
export interface Say {
  /** 欄の名前（読み上げ） */
  label: string;
  /** かわるがわる見せる例 */
  hints: readonly string[];
}

/** 話しかけた返事。言葉と、する事 */
export interface Reply {
  say?: string;
  /** 返事を見せておく秒 */
  seconds?: number;
  /** 動きの名前（役者が知っている） */
  play?: string;
  /** ひらく、とじる */
  open?: boolean;
  glow?: boolean;
  tone?: number;
  pace?: number;
  value?: number;
  phase?: Phase;
  /** 部屋を暗くする、明るくする */
  night?: boolean;
  /** 実物の大きさで見る */
  life?: boolean;
  /** 見つけるに出す紙を開く */
  offer?: boolean;
}

/** くわしくの下に置く、する事 */
export interface Deed {
  key: string;
  label: string;
  /** 確かめる文と、進む字（消す、取り消すなど、戻せない事だけ） */
  ask?: { text: string; yes: string; no: string };
  /** できなかったら、その文を返す */
  run: () => Promise<string | null> | string | null;
}

/** くわしく */
export interface Facts {
  rows: readonly (readonly [string, string])[];
  notes: readonly { title: string; text: string }[];
  deeds?: readonly Deed[];
}

/** 買う紙の中身 */
export interface Bill {
  price: string;
  when: string;
  /** 届け先、払い方 */
  rows?: readonly (readonly [string, string])[];
  key: string;
  done: string;
  note: string;
  /** 買った */
  buy: () => void;
}

/** 見つけるに出す紙の中身。名前と1行は、その場で直せる */
export interface Offer {
  /** 紙の名前（読み上げ） */
  title: string;
  name: { label: string; value: string };
  line: { label: string; value: string };
  price: string;
  /** 値段の下の小さい字 */
  share: string;
  key: string;
  done: string;
  note: string;
  /** 出した */
  post: (name: string, line: string) => void;
}

/** 物を進める側。見本、本当に頼んだ物、棚の物で、中身が違う。部屋は、ここに聞くだけ */
export interface Host {
  /** 部屋に入った。中身を読み直したら refresh を呼ぶ */
  enter?: (thing: Thing, refresh: () => void) => void;
  /** 今の段で言う文 */
  lines: (thing: Thing) => Lines;
  /** 今の段で、部屋の下に出す物 */
  act?: (thing: Thing) => Act | null;
  /** 今の段で、話しかけられるか */
  say?: (thing: Thing) => Say | null;
  /** 話しかけられた */
  hear?: (thing: Thing, words: string) => Reply;
  /** 時計が進んだ（thing.since が、今の段に入ってからの秒）。次の段へ進むなら、その段 */
  next?: (thing: Thing) => Phase | null;
  /** 部屋の外にいる時に、知らせる文（なければ知らせない） */
  news?: (thing: Thing) => string | null;
  /** 一覧で、今の様子を言う文（読み上げ） */
  state: (thing: Thing) => string;
  facts?: (thing: Thing) => Facts;
  bill?: (thing: Thing) => Bill;
  offer?: (thing: Thing) => Offer;
  /** 中の部品に触った時に出す名前 */
  part?: (ref: string) => string | null;
  /** 名前や説明にない言葉でも、その物を探しているか（言いかえ） */
  means?: (thing: Thing, words: string) => boolean;
}

export interface Thing {
  /** この物の部屋の道。物の名札にもなる */
  path: string;
  /** 頼んだ言葉。部屋の名前になる */
  words: string;
  /** 部屋の名前を、頼んだ言葉と変える時だけ（だれも頼んでいない物は、空） */
  title?: string;
  /** 一覧と知らせで使う、短い呼び名 */
  name: string;
  /** 見つけるで、名前の下に出す1行 */
  line?: string;
  /** 作った人 */
  maker?: string;
  /** 値段（そのまま出す字）と、その額（円。探す時に比べる） */
  price?: string;
  yen?: number;
  phase: Phase;
  /** 今の段に入ってからの秒 */
  since: number;
  /** 形。まだなければ null（しずくで見せる） */
  shape: Shape | null;
  /** 届く箱の中の大きさ（mm） */
  size: Size;
  /** 大きさのつまみ、色の濃さ（0 黒、1 白）、動く速さ */
  value: number;
  tone: number;
  pace: number;
  /** 見本か（本物の注文や設計ではない） */
  sample: boolean;
  host: Host;
}

/** まっさらな物 */
export const makeThing = (part: Pick<Thing, 'path' | 'words' | 'host'> & Partial<Thing>): Thing => ({
  name: part.words,
  phase: 'think',
  since: 0,
  shape: null,
  size: [60, 60, 60],
  value: 0,
  tone: 1,
  pace: 1,
  sample: false,
  ...part,
});

const ORDERED: readonly Phase[] = ['parts', 'build', 'test', 'ship', 'box', 'here', 'work', 'sent'];
/** 作ると決めた後か */
export const isOrdered = ({ phase }: Thing): boolean => ORDERED.includes(phase);

/** 決めることがあるか（一覧で印を付ける） */
export const isWaiting = ({ phase }: Thing): boolean => phase === 'lack' || phase === 'draft';

/** 絵にして、人に見せられるか：形があり、成り立つと分かっている物 */
export const isShowable = ({ phase, shape }: Thing): boolean => shape !== null && (phase === 'ok' || phase === 'here' || phase === 'shown');

/** 続きがあるか（はじめの画面に出す）：決める、買うかを選ぶ、箱を開ける */
export const isOpen = (thing: Thing): boolean => isWaiting(thing) || thing.phase === 'ok' || thing.phase === 'box';
