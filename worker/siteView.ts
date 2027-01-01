// 中の画面に入れる人か（サイトの形は siteMode.ts）。"live" ではだれでも、"soon" では運営だけが入れる。
// 人によって答えが変わるので、これを使って描いた応答はキャッシュしない（道の側で private, no-store を付ける）。

import type { Context } from 'hono';
import type { Env } from './env';
import { getSessionUser } from './session';
import { siteModeOf } from './siteMode';

export async function canEnter(c: Context<{ Bindings: Env }>): Promise<boolean> {
  return siteModeOf(c.env) === 'live' || (await getSessionUser(c))?.isOperator === true;
}
