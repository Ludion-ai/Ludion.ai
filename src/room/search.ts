// 見つけるの探し方。言葉を、置く場所の広さ、払える額、そのほかの言葉に分けて読む。
// 「5cm の所に入る物」は、名前でなく、その物の本当の寸法で探す。物の種類は、ここでは知らない。

/** 置く場所（幅、奥行き、高さ。mm）。言っていない向きは、いくらでも空いている */
export type Space = readonly [number, number, number];

export interface Search {
  /** 名前や説明に入っているはずの言葉（plain の形） */
  words: readonly string[];
  space: Space | null;
  yen: number | null;
}

/** 比べる時の形。全角と半角、大文字と小文字、ひらがなとカタカナを、同じ字と見る */
export const plain = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 0x60));

const either = (...parts: readonly string[]): string => `(?:${parts.join('|')})`;

// 下の字は、どれも plain の形
/** 単位の頭の字と、その長さ（mm） */
const UNITS: readonly (readonly [string, number])[] = [['ミ', 1], ['mm', 1], ['セ', 10], ['c', 10], ['i', 25.4], ['メ', 1000], ['m', 1000]];
const UNIT = either('[ミセ][リン]チ?(?:メートル)?', 'メートル', '[cm]m', 'inch(?:es)?', 'm(?![a-z])', 'in(?![a-z])');
const NUMBER = String.raw`\d+(?:\.\d+)?`;
const LENGTH = new RegExp(String.raw`(${NUMBER})\s*(${UNIT})?`, 'g');
const SIDES = ['(幅|ハバ|横|ヨコ|width)', '(奥行キ?|オクユキ|縦|タテ|depth)', '(高サ|タカサ|厚[サミ]|アツ[サミ]|height)'];
/** 「5cm」「20×15cm」「幅 20cm」 */
const PLACE = new RegExp(String.raw`(?:${either(...SIDES)}[\sハガノ:]*)?(${NUMBER}\s*${UNIT}?(?:\s*[x×*]\s*${NUMBER}\s*${UNIT}?)*)`, 'g');
/** 「3000円」「1万5千円」「¥3,000」 */
const YEN = new RegExp(String.raw`¥\s*(\d[\d,]*)|(?:(${NUMBER})万)?(?:(${NUMBER})千)?(\d[\d,]*)?\s*(?:円|yen)`, 'g');
/** 広さと額の、前と後ろに付く字。ここを抜いた残りが、物の名前 */
const CUT = '\u0000';
const BEFORE = new RegExp(`${either('長サ', 'ナガサ', '大キサ', 'オオキサ', '寸法', '直径', '予算', '価格', String.raw`\b(?:products?|that|fits?|in|into|inside|under|within|below|less than|smaller than|up to|an?)\b`, String.raw`\s`)}*${CUT}`, 'g');
const AFTER = new RegExp(`${CUT}${either(String.raw`[\s、。ノニデガヲ]`, '場所', 'バショ', '所', 'トコロ', '隙間', 'スキマ', '[クグ]ライ', '以下', '以内', '未満', 'マデ', 'ヨリ', '小サ[イナ]', 'チイサ[イナ]', '安[イク]', 'ヤス[イク]', '入ル', 'ハイル', '収マル', 'オサマル', '置ケル', 'オケル', '買エル', 'カエル', '購入デキル', '物', 'モノ', '製品', '商品', 'wide|tall|high|deep|long', 'or (?:less|smaller)')}*`, 'g');

/** 「20×15cm」を、mm の並びに。単位のない数は、後ろの数と同じ単位。単位が1つもなければ、長さではない */
function lengthsOf(text: string): number[] | null {
  const found = [...text.matchAll(LENGTH)].map(([, number, unit]) => ({ number: Number(number), unit: UNITS.find(([head]) => unit?.startsWith(head))?.[1] }));
  const last = found.findLast(({ unit }) => unit)?.unit;
  return last ? found.map(({ number }, index) => number * (found.slice(index).find(({ unit }) => unit)?.unit ?? last)) : null;
}

const numberOf = (text = '0'): number => Number(text.replace(/,/g, ''));

export function read(query: string): Search {
  const space: [number, number, number] = [Infinity, Infinity, Infinity];
  let yen: number | null = null;
  const rest = plain(query)
    .replace(YEN, (all, mark?: string, man?: string, sen?: string, one?: string) => {
      if (!mark && !man && !sen && !one) return all;
      yen = mark ? numberOf(mark) : numberOf(man) * 10000 + numberOf(sen) * 1000 + numberOf(one);
      return CUT;
    })
    .replace(PLACE, (all, width?: string, depth?: string, height?: string, text = '') => {
      const lengths = lengthsOf(text);
      if (!lengths || lengths.length > 3) return all;
      const side = [width, depth, height].findIndex(Boolean);
      if (side >= 0) [space[side]] = lengths;
      // 1つだけなら、どの向きも、そこまで。2つなら、置く面の広さ
      else if (lengths.length === 1) space.fill(lengths[0]);
      else lengths.forEach((length, index) => void (space[index] = length));
      return CUT;
    });
  const words = rest.replace(BEFORE, CUT).replace(AFTER, ' ').split(/\s+/).filter(Boolean);
  return { words, space: space.some(Number.isFinite) ? space : null, yen };
}

const HALF = /(?:^|[^a-z\d._-])[\d.,万千]+\s*(?:[cmiミメ]|セン?)?$/;
/** 単位をまだ書いていない、数の途中か（「5」「5c」「3千」） */
export const isHalf = (query: string): boolean => HALF.test(plain(query));

/** その場所に置けるか。上から見た向きは、回してよい。逆さにはしない */
export const fits = ([width, depth, height]: readonly number[], [w, d, h]: Space): boolean => height <= h && ((width <= w && depth <= d) || (depth <= w && width <= d));
