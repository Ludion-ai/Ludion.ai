// / の画面。だれが開いたかで変わる。
// - 中に入れて、ログインしている人：/home へ送る
// - 中に入れて、ログインしていない人：作る（同じ画面。本人の物は読まない）
// - 中に入れない人（準備中の、運営でない人）：準備中のページ

import type { Context } from 'hono';
import { copyFor } from '../src/copies';
import { localeOfPath, localizedPath } from '../src/i18n';
import type { Env } from './env';
import { renderRoom } from './pages';
import { getSessionUser } from './session';
import { canEnter } from './siteView';
import { renderDocument } from './ssr';

export async function renderHome(c: Context<{ Bindings: Env }>): Promise<Response> {
  const locale = localeOfPath(c.req.path);
  const { soon, room } = copyFor(locale);
  const inside = await canEnter(c);
  const response =
    inside && (await getSessionUser(c))
      ? c.redirect(localizedPath(locale, '/home'), 302)
      : inside
        ? await renderRoom(c, { title: room.home.pageTitle, description: room.home.description, path: '/' })
        : await renderDocument(c, { head: { title: soon.pageTitle, description: soon.description, path: '/' } });
  // 人によって答えが違う。キャッシュのキーに cookie は入らないので、どれも残さない（cachePolicy.ts）
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
