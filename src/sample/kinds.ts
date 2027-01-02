// 見本の中身。形と大きさは、これまでの計算の数。値段、日付、答えの流れは、見本。運営にだけ出す（日本語だけ）。

import { madeShape } from '../room/shapes';
import type { Size } from '../room/stage/box';
import type { Lines, Reply, Ruler, Shape } from '../room/thing';

/** 話しかけた言葉と、その返事 */
export interface Command {
  say: RegExp;
  reply: Reply | ((words: string) => Reply);
}

export interface Kind {
  words: string;
  name: string;
  line: string;
  /** 前の言い方（words、name、line）。この端末に残っている見本を、今の言い方で見せる */
  once?: readonly string[];
  /** この言葉が入っていたら、この物 */
  match: RegExp;
  price: number;
  /** 見つけるでの、作った人 */
  maker: string;
  /** 見つけるでの、部屋の道 */
  path: string;
  shape: Shape;
  size: Size;
  /** 足りない時の、つまみと文 */
  ruler?: Ruler;
  lack?: (value: number) => Lines;
  facts: readonly (readonly [string, string])[];
  sure: string;
  notYet: string;
  talk: readonly string[];
  change: readonly string[];
  commands: readonly Command[];
}

const NOT_MADE = '実物は製作していません。';
const FITS = '部品が筐体に収まり、蓋が閉じることを、計算で確認しています。';
const CHANGE = ['黒に変更', '内部を表示'];

const lights: readonly Command[] = [
  { say: /消|暗/, reply: { glow: false } },
  { say: /つけ|点灯|光|明る/, reply: { glow: true } },
];

/** 「A にコピーを割り当て」の、後ろの方 */
const jobOf = (words: string): string => words.replace(/^\s*[A-Da-dＡ-Ｄ]\s*(を|は|に)?\s*/, '').replace(/\s*(を?(割り?当て?|設定)(る|て|する|して)?|に(する|して|変更)?|へ)?(ください)?[。.]?\s*$/, '') || 'その操作';
const keys: readonly Command[] = ['AaＡ', 'BbＢ', 'CcＣ', 'DdＤ'].map((letters, index) => ({
  say: new RegExp(`^\\s*[${letters}]`),
  reply: (words) => ({ play: `press:${index}`, say: `${letters[0]} に「${jobOf(words)}」を割り当てました。` }),
}));

export type Kinds = Readonly<Record<string, Kind>>;

/** 見つけるに並ぶ順。はじめに真ん中に来るのは、2 つ目 */
const KINDS: Kinds = {
  lamp: {
    words: '机上用の小型照明',
    name: '小型照明',
    line: '3.4 × 2.4 cm、USB-C 接続',
    once: ['机のすみの、小さな明かり', '小さな明かり', '3.4 × 2.4 cm。USB-C でつなぎます。'],
    match: /明かり|あかり|ランプ|ライト|照明|光/,
    price: 9800,
    maker: 'Ludion',
    path: '/made/lamp',
    shape: madeShape('lamp'),
    size: [34, 25, 12],
    facts: [
      ['寸法', '3.4 × 2.4 × 1.2 cm'],
      ['接続方式', 'USB-C'],
    ],
    sure: FITS,
    notYet: NOT_MADE,
    talk: ['室内灯を消す', '消灯', '点灯'],
    change: CHANGE,
    commands: lights,
  },
  keypad: {
    words: '左手で操作する、4 キーのキーボード',
    name: '小型キーボード',
    line: '6.2 × 4.4 cm、USB-C 接続',
    once: ['左手だけで使う、4 つのキー', '4 つのキー', '6.2 × 4.4 cm。USB-C でつなぎます。'],
    match: /キー|ボタン|ショートカット|左手|パソコン/,
    price: 9800,
    maker: 'Ludion',
    path: '/made/keypad-4',
    shape: madeShape('keypad-4'),
    size: [62, 45, 27],
    facts: [
      ['寸法', '6.2 × 4.4 × 2.7 cm'],
      ['接続方式', 'USB-C'],
    ],
    sure: FITS,
    notYet: NOT_MADE,
    talk: ['A にコピーを割り当て', 'B に貼り付けを割り当て'],
    change: CHANGE,
    commands: keys,
  },
  light3: {
    words: '順番に点灯する、3 灯の照明',
    name: '3 灯照明',
    line: '4.8 × 2.4 cm、USB-C 接続',
    once: ['順番に光る、3 つの明かり', '3 つの明かり', '4.8 × 2.4 cm。USB-C でつなぎます。'],
    match: /順番|3 ?[つ灯]|三[つ灯]|信号/,
    price: 9800,
    maker: '見本利用者',
    path: '/made/light-3',
    shape: madeShape('light-3'),
    size: [48, 25, 12],
    facts: [
      ['寸法', '4.8 × 2.4 × 1.2 cm'],
      ['接続方式', 'USB-C'],
    ],
    sure: FITS,
    notYet: NOT_MADE,
    talk: ['室内灯を消す', '消灯', '点灯'],
    change: CHANGE,
    commands: lights,
  },
};

/** 足す物。だれにでも見せる物と同じ名前なら、代わりに出す。null なら、並べない */
export type Extra = Readonly<Record<string, Kind | null>>;

/** 見本の物の全部。more は、まだ公開していない物（src/examples/more.ts）。だれにでも見せる物の、前に並ぶ */
export function gather(more: Extra = {}) {
  const of = (name: string): Kind | null => more[name] ?? KINDS[name] ?? null;
  const row = [...new Set([...Object.keys(more), ...Object.keys(KINDS)])].filter((name) => more[name] !== null);
  // 言葉から選ぶ時は、後ろから見る。「順番に点灯する、3 灯の照明」は、ほかの照明より先
  const order = [...row].reverse();
  const first = (suits: (kind: Kind) => boolean): string | null =>
    order.find((name) => {
      const kind = of(name);
      return kind !== null && suits(kind);
    }) ?? null;
  return {
    /** 見つけるに並ぶ順 */
    row,
    of,
    /** 言葉から選ぶ。言葉がそのまま同じ物を、先に見る */
    find: (words: string): string | null => first((kind) => kind.words === words) ?? first(({ match }) => match.test(words)),
  };
}
