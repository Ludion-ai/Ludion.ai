// まだ公開していない物の例。形も言葉も、このリポジトリには置かない。運営だけが読める置き場（worker/review.ts）から読む。
// 置いてなければ、だれにでも見せる例（ideas.ts、src/sample/kinds.ts）だけで動く。

import type { Locale } from '../i18n';
import type { Idea } from '../room/thing';
import type { Extra } from '../sample/kinds';
import type { Tools } from './tools';

export interface More {
  /** はじめの画面に浮かぶ例。だれにでも見せる例の、代わりに出す */
  ideas: Readonly<Record<Locale, readonly Idea[]>>;
  /** 見本にする物 */
  kinds: Extra;
}

/** 置き場のファイル。道具を受け取って、例を返す。置いてなければ null */
type Open = ((tools: Tools) => More) | null;

const FILE = '/api/review/examples.js';

async function read(): Promise<More | null> {
  try {
    const [file, { TOOLS }] = await Promise.all([import(/* @vite-ignore */ FILE) as Promise<{ default: Open }>, import('./tools')]);
    return file.default?.(TOOLS) ?? null;
  } catch (error) {
    console.error('まだ公開していない例を読めなかった', error);
    return null;
  }
}

let reading: Promise<More | null> | null = null;

/** 運営の時だけ呼ぶ。読むのは1回だけ */
export const loadMore = (): Promise<More | null> => (reading ??= read());
