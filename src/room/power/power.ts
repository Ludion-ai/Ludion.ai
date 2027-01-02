// 物に電気を通す、画面の側の入口。中身のファイルを読み、動かす所（worker.ts）へ渡して、光と字を受け取る。

import { readShape } from '../stage/file';
import type { Hand, Inside } from './live';
import type { Stroke } from './usb';
import type { Ask, Tell } from './worker';

/** ファイルの中身。flash は、しまう所の位置と、そこに入れる物（base64） */
type Packed = Omit<Inside, 'flash'> & { flash: readonly (readonly [at: number, bytes: string])[] };

const chips = new Map<string, Promise<Uint8Array>>();

/** チップの土台（MicroPython）。どの物も同じなので、1度だけ読む */
function readChip(url: string): Promise<Uint8Array> {
  let found = chips.get(url);
  if (!found) {
    found = readShape(url).then((bytes) => new Uint8Array(bytes));
    found.catch(() => chips.delete(url));
    chips.set(url, found);
  }
  return found;
}

/** 中身のファイルを読む。chip は、チップの土台の場所 */
export async function readInside(url: string, chip: string): Promise<Inside> {
  const packed = JSON.parse(new TextDecoder().decode(await readShape(url))) as Packed;
  const own = packed.flash.map(([at, bytes]) => ({ at, bytes: Uint8Array.from(atob(bytes), (letter) => letter.charCodeAt(0)) }));
  return { ...packed, flash: own.length > 0 ? [{ at: 0, bytes: await readChip(chip) }, ...own] : [] };
}

/** 電気が通ってから、起きる事 */
export interface Events {
  ready: () => void;
  /** 光る部品の、目に見える明るさ（0〜1） */
  glow: (part: string, level: number) => void;
  /** 差した先のパソコンが、キーボードなどだと気づいた */
  joined: () => void;
  /** 差した先に、キーなどが届いた */
  stroke: (stroke: Stroke) => void;
}

export class Power {
  private readonly worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private parts: readonly string[] = [];
  /** いちばん明るい所の、今の明るさ（0〜1） */
  brightest = 0;

  constructor(
    private readonly inside: Inside,
    events: Events,
  ) {
    this.worker.onmessage = ({ data }: MessageEvent<Tell>) => {
      if (data.kind === 'stroke') events.stroke(data.stroke);
      else if (data.kind === 'joined') events.joined();
      else if (data.kind === 'glow') {
        this.brightest = Math.max(0, ...data.levels);
        data.levels.forEach((level, index) => events.glow(this.parts[index], level));
      } else {
        this.parts = data.parts;
        events.ready();
      }
    };
    this.ask({ kind: 'start', inside });
    if (document.hidden) this.hide();
    document.addEventListener('visibilitychange', this.hide);
  }

  private ask(ask: Ask): void {
    this.worker.postMessage(ask);
  }

  private readonly hide = (): void => this.ask({ kind: 'rest', on: document.hidden });

  /** 線を差す部品 */
  get port(): string | undefined {
    return this.inside.port;
  }

  /** 手で動かせる部品の、全部 */
  get hands(): readonly Hand[] {
    return this.inside.hands;
  }

  /** その部品の、動かし方。手で動かせない部品なら undefined */
  hand(part: string): Hand | undefined {
    return this.hands.find((hand) => hand.part === part);
  }

  push(part: string, on: boolean): void {
    this.ask({ kind: 'push', part, on });
  }

  turn(part: string, clicks: number): void {
    this.ask({ kind: 'turn', part, clicks });
  }

  rate(times: number): void {
    this.ask({ kind: 'rate', times });
  }

  /** 電気を切る */
  end(): void {
    document.removeEventListener('visibilitychange', this.hide);
    this.worker.terminate();
  }
}
