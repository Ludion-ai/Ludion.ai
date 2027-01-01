// / の画面。だれが開いたかで変わる。
// - 中に入れて、ログインしている人：ハブ（/home）へ送る
// - 中に入れて、ログインしていない人：入口
// - 中に入れない人（準備中の、運営でない人）：準備中のページ

import type { Context } from 'hono';
import { copyFor } from '../src/copies';
import { localeOfPath, localizedPath } from '../src/i18n';
import type { Env } from './env';
import { landingPage } from './pages';
import { getSessionUser } from './session';
import { canEnter } from './siteView';
import { renderDocument } from './ssr';

export async function renderHome(c: Context<{ Bindings: Env }>): Promise<Response> {
  const locale = localeOfPath(c.req.path);
  const { soon, site } = copyFor(locale);
  const inside = await canEnter(c);
  const response =
    inside && (await getSessionUser(c))
      ? c.redirect(localizedPath(locale, '/home'), 302)
      : inside
        ? await renderDocument(c, {
            inside,
            // ここへ来るのは、ログインしていない人だけ。ログインした人の帯を、端末の控えでは出さない
            anon: true,
            page: await landingPage(c),
            head: { title: site.landing.pageTitle, description: site.landing.description, path: '/' },
          })
        : await renderDocument(c, { head: { title: soon.pageTitle, description: soon.description, path: '/' } });
  // 人によって答えが違う。キャッシュのキーに cookie は入らないので、どれも残さない（cachePolicy.ts）
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
