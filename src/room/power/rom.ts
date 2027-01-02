// チップの中の、書き換えられない道具箱（番地 0 から 16 KB）の代わり。
// 中のプログラムは、数えること、写すこと、小数の計算、しまう所の書き直しを、ここに頼む。
// 本物の中身は写さない。置き場所と、渡す数と、返る数だけを合わせて、仕事はこちらでする。
// 道具の1つずつは「止まれ」と「戻れ」の2つの命令。「止まれ」に来たら、番号の仕事をして、戻る。

import type { RP2040 } from 'rp2040js';

/** 1つの仕事。r は、チップの手元の16個の数。返すのは、本物ならかかる刻みの数（だいたい） */
type Job = (chip: RP2040, r: Uint32Array) => number;

const ROM = 0x4000;
const FLASH = 0x10000000;
const RAM = 0x20000000;
/** しまう所を、1区切り（4 KB）消すのと、1枚（256 バイト）書くのにかかる刻み。よくある部品の、ふつうの時間（45 ms、0.4 ms） */
const ERASE = { size: 4096, ticks: 5_600_000 };
const WRITE = { size: 256, ticks: 50_000 };

// --- 小数 -----------------------------------------------------------------
// とても小さい数は 0、数でない物は無限大として扱う（本物の決まり）

const cell = new DataView(new ArrayBuffer(8));
const TINY = { f: 2 ** -126, d: 2 ** -1022 };
const clean = (value: number, tiny: number): number => (Number.isNaN(value) ? Infinity : value !== 0 && Math.abs(value) < tiny ? (value < 0 ? -0 : 0) : value);
const below = (value: number): boolean => value < 0 || Object.is(value, -0);
/** 答えが決まらない掛け算と割り算（0×∞、0÷0 など）は、符号だけを決めて、無限大にする */
const signed = (answer: number, a: number, b: number): number => (Number.isNaN(answer) && below(a) !== below(b) ? -Infinity : answer);

function getF(r: Uint32Array, at: number): number {
  const bits = r[at];
  cell.setUint32(0, bits);
  const value = cell.getFloat32(0);
  return Number.isNaN(value) ? (bits >>> 31 ? -Infinity : Infinity) : clean(value, TINY.f);
}

function putF(r: Uint32Array, value: number): void {
  cell.setFloat32(0, clean(Math.fround(value), TINY.f));
  r[0] = cell.getUint32(0);
}

function getD(r: Uint32Array, at: number): number {
  cell.setUint32(0, r[at + 1]);
  cell.setUint32(4, r[at]);
  const value = cell.getFloat64(0);
  return Number.isNaN(value) ? (r[at + 1] >>> 31 ? -Infinity : Infinity) : clean(value, TINY.d);
}

function putD(r: Uint32Array, value: number): void {
  cell.setFloat64(0, clean(value, TINY.d));
  r[1] = cell.getUint32(0);
  r[0] = cell.getUint32(4);
}

const getL = (r: Uint32Array, at: number, minus: boolean): bigint => {
  const value = (BigInt(r[at + 1]) << 32n) | BigInt(r[at]);
  return minus ? BigInt.asIntN(64, value) : value;
};
const putL = (r: Uint32Array, value: bigint): void => {
  r[0] = Number(value & 0xffffffffn);
  r[1] = Number((value >> 32n) & 0xffffffffn);
};

/** 64 ビットの整数を小数にする。このあと 32 ビットに丸めるなら、落ちる桁に 1 があった印を、いちばん下の桁に残す（丸めを2度しない） */
function widen(value: bigint, wide: boolean): number {
  const size = value < 0n ? -value : value;
  if (wide || size < 1n << 53n) return Number(value);
  const drop = 11n;
  const kept = (size >> drop) | ((size & ((1n << drop) - 1n)) === 0n ? 0n : 1n);
  return (value < 0n ? -1 : 1) * Number(kept) * 2 ** 11;
}

const hold = (value: number, low: number, high: number): number => (value <= low ? low : value >= high ? high : Math.floor(value));
const holdL = (value: number, low: bigint, high: bigint): bigint => (value <= Number(low) ? low : value >= Number(high) ? high : BigInt(Math.floor(value)));

const INT = [-(2 ** 31), 2 ** 31 - 1] as const;
const UINT = [0, 2 ** 32 - 1] as const;
const INT64 = [-(1n << 63n), (1n << 63n) - 1n] as const;
const UINT64 = [0n, (1n << 64n) - 1n] as const;

/** 2つの数の比べ。-1、0、1 */
const order = (a: number, b: number): number => (a < b ? -1 : a > b ? 1 : 0);

/** 小数の道具の並び。f は 32 ビット、d は 64 ビット。並びは、本物の表の順 */
function floats(wide: boolean): (Job | null)[] {
  const [get, put] = wide ? [getD, putD] : [getF, putF];
  const second = wide ? 2 : 1;
  const ticks = (narrow: number, double: number): number => (wide ? double : narrow);
  const two =
    (cost: number, work: (a: number, b: number) => number): Job =>
    (_, r) => {
      put(r, work(get(r, 0), get(r, second)));
      return cost;
    };
  const one =
    (cost: number, work: (a: number) => number): Job =>
    (_, r) => {
      put(r, work(get(r, 0)));
      return cost;
    };
  const toInt =
    ([low, high]: readonly [number, number], places: boolean): Job =>
    (_, r) => {
      const scale = places ? 2 ** (r[second] | 0) : 1;
      r[0] = hold(get(r, 0) * scale, low, high);
      return ticks(40, 50);
    };
  const fromInt =
    (minus: boolean, places: boolean): Job =>
    (_, r) => {
      put(r, (minus ? r[0] | 0 : r[0]) * (places ? 2 ** -(r[1] | 0) : 1));
      return ticks(50, 50);
    };
  const toLong =
    ([low, high]: readonly [bigint, bigint], places: boolean): Job =>
    (_, r) => {
      const scale = places ? 2 ** (r[second] | 0) : 1;
      putL(r, holdL(get(r, 0) * scale, low, high));
      return ticks(60, 60);
    };
  const fromLong =
    (minus: boolean, places: boolean): Job =>
    (_, r) => {
      put(r, widen(getL(r, 0, minus), wide) * (places ? 2 ** -(r[2] | 0) : 1));
      return ticks(60, 60);
    };
  const compare: Job = (_, r) => {
    r[0] = order(get(r, 0), get(r, second));
    return ticks(39, 39);
  };
  return [
    two(ticks(71, 91), (a, b) => a + b),
    two(ticks(74, 95), (a, b) => a - b),
    two(ticks(69, 155), (a, b) => signed(a * b, a, b)),
    two(ticks(71, 183), (a, b) => signed(a / b, a, b)),
    compare,
    // 比べた答えを、手元の印（答えを 0 と比べた時の N、Z、C、V）でも返す
    (chip, r) => {
      const cost = compare(chip, r);
      const { core } = chip;
      core.N = r[0] !== 0 && r[0] !== 1;
      core.Z = r[0] === 0;
      core.C = true;
      core.V = false;
      return cost;
    },
    one(ticks(63, 169), (a) => (a < 0 ? -Infinity : Math.sqrt(a))),
    toInt(INT, false),
    toInt(INT, true),
    toInt(UINT, false),
    toInt(UINT, true),
    fromInt(true, false),
    fromInt(true, true),
    fromInt(false, false),
    fromInt(false, true),
    one(ticks(587, 1617), Math.cos),
    one(ticks(587, 1618), Math.sin),
    one(ticks(667, 1891), Math.tan),
    null,
    one(ticks(546, 804), Math.exp),
    one(ticks(526, 428), (a) => (a <= 0 ? -Infinity : Math.log(a))),
    compare,
    two(ticks(599, 2168), Math.atan2),
    fromLong(true, false),
    fromLong(true, true),
    fromLong(false, false),
    fromLong(false, true),
    toLong(INT64, false),
    toLong(INT64, true),
    toLong(UINT64, false),
    toLong(UINT64, true),
    wide
      ? (_, r) => {
          putF(r, getD(r, 0));
          return 30;
        }
      : (_, r) => {
          putD(r, getF(r, 0));
          return 25;
        },
  ];
}

// --- 数えること、写すこと --------------------------------------------------

const ones = (value: number): number => {
  let left = value >>> 0;
  let count = 0;
  for (; left; left &= left - 1) count += 1;
  return count;
};
const flip = (value: number): number => {
  let out = 0;
  for (let index = 0; index < 32; index++) if (value & (1 << index)) out |= 1 << (31 - index);
  return out >>> 0;
};

/** その番地から続く size バイトが、読み書きできる所にあれば、そこ。なければ null（1つずつ写す） */
function room(chip: RP2040, address: number, size: number, write: boolean): Uint8Array | null {
  const at = address - RAM;
  if (at >= 0 && at + size <= chip.sram.length) return chip.sram.subarray(at, at + size);
  if (write) return null;
  const from = address - FLASH;
  return from >= 0 && from + size <= chip.flash.length ? chip.flash.subarray(from, from + size) : null;
}

const fill: Job = (chip, r) => {
  const [to, value, size] = r;
  const place = room(chip, to, size, true);
  if (place) place.fill(value & 0xff);
  else for (let index = 0; index < size; index++) chip.writeUint8(to + index, value & 0xff);
  return 30 + size / 4;
};

const copy: Job = (chip, r) => {
  const [to, from, size] = r;
  const source = room(chip, from, size, false);
  const target = room(chip, to, size, true);
  if (source && target) target.set(source);
  else for (let index = 0; index < size; index++) chip.writeUint8(to + index, chip.readUint8(from + index));
  return 30 + size / 2;
};

const none: Job = () => 20;

/** 名前（2文字）から引く道具 */
const TOOLS: Record<string, Job> = {
  P3: (_, r) => {
    r[0] = ones(r[0]);
    return 20;
  },
  R3: (_, r) => {
    r[0] = flip(r[0]);
    return 20;
  },
  L3: (_, r) => {
    r[0] = Math.clz32(r[0]);
    return 20;
  },
  T3: (_, r) => {
    r[0] = r[0] === 0 ? 32 : 31 - Math.clz32(r[0] & -r[0]);
    return 20;
  },
  MS: fill,
  S4: fill,
  MC: copy,
  C4: copy,
  // しまう所と、つなぐ、離す。ここでは、いつもつながっている
  IF: none,
  EX: none,
  FC: none,
  CX: none,
  RE: (chip, r) => {
    chip.flash.fill(0xff, r[0], r[0] + r[1]);
    return (r[1] / ERASE.size) * ERASE.ticks;
  },
  RP: (chip, r) => {
    const [to, from, size] = r;
    // 1 を 0 にはできるが、0 を 1 にはできない（消すまで）
    for (let index = 0; index < size; index++) chip.flash[to + index] &= chip.readUint8(from + index);
    return (size / WRITE.size) * WRITE.ticks;
  },
};

// --- 道具箱を組む ----------------------------------------------------------

/** 起きた時と、どうにもならない時の番号。来たら、チップは止まったと見る */
export const HALT = 0;

const jobs: Job[] = [none];
const bytes = new DataView(new ArrayBuffer(ROM));
const STUBS = 0x40;
const stub = (index: number): number => (STUBS + index * 4) | 1;
const add = (job: Job): number => stub(jobs.push(job) - 1);

/** 名前と場所の表を引く（r0 が表、r1 が名前） */
const look: Job = (chip, r) => {
  let at = r[0];
  for (let name = chip.readUint16(at); name !== 0 && name !== r[1]; name = chip.readUint16(at)) at += 4;
  r[0] = chip.readUint16(at) === 0 ? 0 : chip.readUint16(at + 2);
  return 40;
};

function write(): void {
  const finder = add(look);
  const functions = Object.entries(TOOLS).map(([name, job]) => [name, add(job)] as const);
  // まだない道具は、来たら止まる所を指す
  const narrow = floats(false).map((job) => (job ? add(job) : stub(HALT)));
  const wide = floats(true).map((job) => (job ? add(job) : stub(HALT)));
  for (let index = 0; index < jobs.length; index++) {
    bytes.setUint16(STUBS + index * 4, 0xbe00 | index, true);
    bytes.setUint16(STUBS + index * 4 + 2, 0x4770, true);
  }
  let at = (STUBS + jobs.length * 4 + 15) & ~15;
  const words = (list: readonly number[]): number => {
    // 表のすぐ前に、いくつあるか
    bytes.setUint8(at + 2, list.length);
    at += 4;
    const start = at;
    for (const value of list) {
      bytes.setUint32(at, value, true);
      at += 4;
    }
    return start;
  };
  const names = (list: readonly (readonly [string, number])[]): number => {
    const start = at;
    for (const [name, place] of list) {
      bytes.setUint16(at, name.charCodeAt(0) | (name.charCodeAt(1) << 8), true);
      bytes.setUint16(at + 2, place, true);
      at += 4;
    }
    at += 4;
    return start;
  };
  const data = names([
    ['SF', words(narrow)],
    ['SD', words(wide)],
  ]);
  const table = names(functions);
  // はじめの番地には、決まった物が並ぶ：手元の置き場、起きる所、止まる所、印、版、表の場所、表を引く道具
  bytes.setUint32(0x00, 0x20041f00, true);
  for (const place of [0x04, 0x08, 0x0c]) bytes.setUint32(place, stub(HALT), true);
  bytes.setUint8(0x10, 'M'.charCodeAt(0));
  bytes.setUint8(0x11, 'u'.charCodeAt(0));
  bytes.setUint8(0x12, 1);
  bytes.setUint8(0x13, 2);
  bytes.setUint16(0x14, table, true);
  bytes.setUint16(0x16, data, true);
  bytes.setUint16(0x18, finder, true);
}
write();

/** チップに入れる中身 */
export const ROM_WORDS: Uint32Array = new Uint32Array(bytes.buffer);

/** 「止まれ」に来た時に呼ぶ。番号の仕事をして、かかる刻みを返す。道具箱の外か、止まる所なら null */
export function romJob(chip: RP2040, code: number): number | null {
  const at = chip.core.PC - 2;
  if (at >= ROM || code === HALT || code >= jobs.length) return null;
  return Math.round(jobs[code](chip, chip.core.registers));
}
