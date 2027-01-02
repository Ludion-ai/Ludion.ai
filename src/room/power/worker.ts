// 電気の通った物を、画面を描くのとは別の所で動かす。本物の時計に合わせて進めて、光と字が変わった時だけ知らせる。

import { type Inside, Live } from './live';
import type { Stroke } from './usb';

/** 頼む事 */
export type Ask =
  | { kind: 'start'; inside: Inside }
  | { kind: 'push'; part: string; on: boolean }
  | { kind: 'turn'; part: string; clicks: number }
  /** 休む、続ける（ほかの画面にいる間は、時計も止まる） */
  | { kind: 'rest'; on: boolean }
  /** 時計を、ふつうの何倍で進めるか */
  | { kind: 'rate'; times: number };

/** 知らせる事 */
export type Tell =
  /** 起きた。光る部品の記号 */
  | { kind: 'ready'; parts: readonly string[] }
  /** 光る部品ごとの、目に見える明るさ（0〜1）。parts の順 */
  | { kind: 'glow'; levels: readonly number[] }
  /** 差した先のパソコンが、キーボードなどだと気づいた */
  | { kind: 'joined' }
  | { kind: 'stroke'; stroke: Stroke };

const port = self as unknown as { onmessage: ((event: MessageEvent<Ask>) => void) | null; postMessage: (tell: Tell) => void };

/** 起きるまでの、いちばん長い時間（ナノ秒）。ここまでは、時計を待たずに進める。差した先が気づいたら、もう起きている */
const WAKE = 1500e6;
/** 1度に続けて動かす長さと、その間（ミリ秒） */
const SLICE = 10;
const BEAT = 6;
/** これより遅れたら、あきらめる（ミリ秒）。間に合わない端末では、飛ばさずに、時間がゆっくり進む */
const LATE = 100;
/** ふつうに明るく見える電流（アンペア）と、目の感じ方（明るさの、ほぼ 2.2 分の 1 乗） */
const BRIGHT = 0.008;
const SENSE = 1 / 2.2;
/** 明るさの段。これより細かい変わり目は、知らせない */
const STEPS = 200;

let live: Live | null = null;
let goal = 0;
let last = 0;
let times = 1;
let resting = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let told = '';

function tell(): void {
  if (!live) return;
  const levels = live.lights.map(({ amps }) => Math.round(Math.min(1, (Math.max(0, amps) / BRIGHT) ** SENSE) * STEPS) / STEPS);
  const key = levels.join();
  if (key === told) return;
  told = key;
  port.postMessage({ kind: 'glow', levels });
}

function beat(): void {
  if (!live || resting) return;
  const now = performance.now();
  goal += (now - last) * 1e6 * times;
  last = now;
  live.run(goal, () => performance.now() < now + SLICE);
  goal = Math.min(goal, live.nanos + LATE * 1e6);
  tell();
  timer = setTimeout(beat, BEAT);
}

function wind(): void {
  clearTimeout(timer);
  last = performance.now();
  beat();
}

port.onmessage = ({ data }) => {
  switch (data.kind) {
    case 'start': {
      let met = false;
      const joined = (): void => {
        met = true;
        port.postMessage({ kind: 'joined' });
      };
      live = new Live(data.inside, { joined, stroke: (stroke) => port.postMessage({ kind: 'stroke', stroke }) });
      live.run(WAKE, () => !met);
      goal = live.nanos;
      port.postMessage({ kind: 'ready', parts: live.lights.map(({ part }) => part) });
      wind();
      break;
    }
    case 'push':
      live?.push(data.part, data.on);
      break;
    case 'turn':
      live?.turn(data.part, data.clicks);
      break;
    case 'rest':
      resting = data.on;
      wind();
      break;
    case 'rate':
      times = data.times;
      break;
  }
};
