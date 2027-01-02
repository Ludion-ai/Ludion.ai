// 差した先のパソコンの役。名乗りを聞いて、キーボードなどの「人が使う物」（HID）なら、押されたキーを読む。
// どのキーが、報告のどこに入っているかは、物が自分で言う表（report descriptor）から読む。物ごとに決めない。

import type { RP2040 } from 'rp2040js';

/** 押された、離された物の番号。page と usage は、USB の決まり（HID Usage Tables）の番号。mods は、いっしょに押していた番号（同じ page） */
export interface Stroke {
  down: boolean;
  page: number;
  usage: number;
  mods: readonly number[];
}

interface Field {
  /** 報告の番号（なければ 0） */
  report: number;
  /** はじめのビットの位置、1つの幅、数 */
  at: number;
  size: number;
  count: number;
  page: number;
  /** 番号のはじめ。並びの時は、値 low が first */
  first: number;
  listed: readonly number[];
  low: number;
  high: number;
  /** 値そのものが番号か（false なら、1つずつが、押した・離したを言う） */
  array: boolean;
}

interface Reader {
  face: number;
  size: number;
  end: number;
  fields: Field[];
  down: Set<number>;
}

const KEYS = 7;
const MODS: readonly [number, number] = [0xe0, 0xe7];
const KIND = { config: 2, face: 4, end: 5, hid: 0x21, report: 0x22 } as const;
const HID = 3;
/** 差してから、起こすまで（ナノ秒）。本物のパソコンは、もう少し長い */
const SETTLE = 20e6;
/** 1つの頼みの間と、返事を待つ長さ（ナノ秒） */
const GAP = 200e3;
const WAIT = 20e6;

/** 物が言う表を読む */
export function readFields(table: Uint8Array): Field[] {
  const fields: Field[] = [];
  const ends = new Map<number, number>();
  let page = 0;
  let low = 0;
  let high = 0;
  let size = 0;
  let count = 0;
  let report = 0;
  let first = 0;
  let listed: number[] = [];
  const kept: [number, number, number, number, number, number][] = [];
  for (let at = 0; at < table.length; ) {
    const head = table[at];
    const length = [0, 1, 2, 4][head & 3];
    let value = 0;
    for (let index = 0; index < length; index++) value |= table[at + 1 + index] << (8 * index);
    const plain = value >>> 0;
    const signed = length === 1 ? (value << 24) >> 24 : length === 2 ? (value << 16) >> 16 : value | 0;
    at += 1 + length;
    switch (head & 0xfc) {
      case 0x04:
        page = plain;
        break;
      case 0x14:
        low = signed;
        break;
      case 0x24:
        // 上の端は、下の端より小さくならない（1バイトで 128 以上を書く物がある）
        high = signed < low ? plain : signed;
        break;
      case 0x74:
        size = plain;
        break;
      case 0x84:
        report = plain;
        break;
      case 0x94:
        count = plain;
        break;
      case 0xa4:
        kept.push([page, low, high, size, report, count]);
        break;
      case 0xb4:
        [page, low, high, size, report, count] = kept.pop() ?? [page, low, high, size, report, count];
        break;
      case 0x08:
        listed.push(plain);
        break;
      case 0x18:
        first = plain;
        break;
      case 0x80: {
        const from = ends.get(report) ?? 0;
        if (!(plain & 1)) fields.push({ report, at: from, size, count, page, first, listed, low, high, array: !(plain & 2) });
        ends.set(report, from + size * count);
        break;
      }
    }
    // 欄や組の区切り（Main の印）では、その場だけの物を忘れる
    if ((head & 0x0c) === 0) {
      first = 0;
      listed = [];
    }
  }
  return fields;
}

function bits(data: Uint8Array, at: number, size: number): number {
  let value = 0;
  for (let index = 0; index < size; index++) if ((data[(at + index) >> 3] >> ((at + index) & 7)) & 1) value |= 1 << index;
  return value >>> 0;
}

/** 報告から、今押されている番号（page を上の 16 ビットに） */
export function readReport(fields: readonly Field[], data: Uint8Array): Set<number> {
  const numbered = fields.some(({ report }) => report !== 0);
  const report = numbered ? data[0] : 0;
  const body = numbered ? data.subarray(1) : data;
  const down = new Set<number>();
  for (const field of fields) {
    if (field.report !== report) continue;
    for (let index = 0; index < field.count; index++) {
      const value = bits(body, field.at + index * field.size, field.size);
      if (field.array) {
        if (value < field.low || value > field.high) continue;
        const usage = field.listed[value - field.low] ?? field.first + value - field.low;
        if (usage !== 0) down.add((field.page << 16) | usage);
      } else if (value !== 0) {
        const usage = field.listed[Math.min(index, field.listed.length - 1)] ?? field.first + index;
        down.add((field.page << 16) | usage);
      }
    }
  }
  return down;
}

const setup = (type: number, request: number, value: number, index: number, length: number): Uint8Array =>
  Uint8Array.of(type, request, value & 0xff, value >> 8, index & 0xff, index >> 8, length & 0xff, length >> 8);

/** 差した先のパソコンが、気づく事 */
export interface Host {
  /** 人が使う物（キーボードなど）が、つながった */
  joined: () => void;
  stroke: (stroke: Stroke) => void;
}

/** チップの差し口に、パソコンをつなぐ */
export function plug(mcu: RP2040, { joined, stroke }: Host): void {
  const usb = mcu.usbCtrl;
  let readers: Reader[] = [];
  let heard: number[] = [];
  let want = 0;
  let next: ((data: Uint8Array) => void) | null = null;
  let later: (() => void) | null = null;
  const alarm = mcu.clock.createAlarm(() => {
    const todo = later;
    later = null;
    todo?.();
  });
  const after = (nanos: number, todo: () => void): void => {
    later = todo;
    alarm.schedule(nanos);
  };
  /** 1つ頼む。返事がそろったら then。返事がなければ、あきらめて then（空） */
  const ask = (packet: Uint8Array, then: (data: Uint8Array) => void): void => {
    heard = [];
    want = packet[0] & 0x80 ? packet[6] | (packet[7] << 8) : 0;
    next = then;
    usb.sendSetupPacket(packet);
    after(WAIT, done);
  };
  const done = (): void => {
    const then = next;
    next = null;
    const data = Uint8Array.from(heard);
    if (then) after(GAP, () => then(data));
  };

  const meet = (): void => {
    readers = [];
    ask(setup(0, 5, 1, 0, 0), () =>
      ask(setup(0x80, 6, KIND.config << 8, 0, 9), (head) => {
        if (head.length < 4) return;
        ask(setup(0x80, 6, KIND.config << 8, 0, head[2] | (head[3] << 8)), (all) => {
          let face = -1;
          let size = 0;
          for (let at = 0; at + 2 <= all.length && all[at] > 1; at += all[at]) {
            const kind = all[at + 1];
            if (kind === KIND.face) {
              face = all[at + 5] === HID ? all[at + 2] : -1;
              size = 0;
            } else if (kind === KIND.hid && face >= 0) size = all[at + 7] | (all[at + 8] << 8);
            else if (kind === KIND.end && face >= 0 && all[at + 2] & 0x80 && size > 0) {
              readers.push({ face, size, end: all[at + 2] & 15, fields: [], down: new Set() });
              face = -1;
            }
          }
          ask(setup(0, 9, all[5] ?? 1, 0, 0), () => learn(0));
        });
      }),
    );
  };
  const learn = (index: number): void => {
    const reader = readers[index];
    if (!reader) {
      if (readers.some(({ fields }) => fields.length > 0)) joined();
      return;
    }
    ask(setup(0x81, 6, KIND.report << 8, reader.face, reader.size), (table) => {
      reader.fields = readFields(table);
      learn(index + 1);
    });
  };

  usb.onResetReceived = () => after(GAP, meet);
  usb.onEndpointWrite = (end, data) => {
    if (end === 0) {
      if (!next) return;
      heard.push(...data);
      // 短い返事か、頼んだ分がそろったら、終わり。読む頼みは、受け取ったと返してから
      if (want === 0) done();
      else if (heard.length >= want || data.length < 64) want = -1;
      return;
    }
    const reader = readers.find((one) => one.end === end);
    if (!reader || reader.fields.length === 0) return;
    const down = readReport(reader.fields, data);
    const mods = [...down].filter((key) => key >> 16 === KEYS && (key & 0xffff) >= MODS[0] && (key & 0xffff) <= MODS[1]).map((key) => key & 0xffff);
    for (const key of down) {
      if (reader.down.has(key) || mods.includes(key & 0xffff)) continue;
      stroke({ down: true, page: key >> 16, usage: key & 0xffff, mods });
    }
    for (const key of reader.down) if (!down.has(key)) stroke({ down: false, page: key >> 16, usage: key & 0xffff, mods });
    reader.down = down;
  };
  usb.onEndpointRead = (end) => {
    // 読む頼みの終わりの、受け取ったという返事。ほかの口には、何も送らない
    if (end !== 0) return;
    usb.endpointReadDone(0, new Uint8Array(0));
    if (want === -1) done();
  };

  // 差した、抜いたは、物が線を引き上げているかで分かる
  let up = false;
  const write = usb.writeUint32.bind(usb);
  usb.writeUint32 = (offset, value) => {
    write(offset, value);
    if (offset !== 0x4c) return;
    const now = (value & (1 << 16)) !== 0;
    if (now === up) return;
    up = now;
    next = null;
    later = null;
    readers = [];
    if (up) after(SETTLE, () => usb.resetDevice());
  };
}
