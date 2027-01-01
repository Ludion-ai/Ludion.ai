// Worker の中身（Hono）。入口の index.ts は fetch だけを export する（Workers のモジュールは、ハンドラーのほかを export できない）。

import { Hono, type Context } from 'hono';
import { account } from './account';
import { auth } from './auth';
import type { Env } from './env';
import { files } from './files';
import { google } from './google';
import { renderHome } from './home';
import { errorType, logError, routeKind } from './log';
import { isLoginNavigation, loginPageWithError } from './loginFlow';
import { me } from './me';
import {
  renderAboutPage,
  renderAccountPage,
  renderHubPage,
  renderLoginPage,
  renderMadeItemPage,
  renderMadePage,
  renderMakePage,
  renderNotFound,
  renderOpsPage,
  renderPrivacyPage,
  renderProductPage,
  renderProductsAdminPage,
  renderProductsPage,
  renderRequestPage,
  renderRequestsPage,
  renderSignupPage,
  renderTermsPage,
  renderWantsPage,
  renderWelcomePage,
} from './pages';
import { passkey } from './passkey';
import { rateLimit } from './rateLimit';
import { review } from './review';
import { publicHandleCheck, signup } from './signup';
import { LLMS_TXT, PREPARING, homeOf, siteModeOf, verdictOf } from './siteMode';
import { canEnter } from './siteView';
import { renderSitemap } from './sitemap';
import { want } from './want';

type App = { Bindings: Env };

export const app = new Hono<App>();

/** 静的なファイル（JS、CSS、書体、絵）。知らない道にはアセットが index.html を返すので、代わりに fallback を返す。 */
async function asset(c: Context<App>, fallback: () => Response | Promise<Response>): Promise<Response> {
  const response = await c.env.ASSETS.fetch(c.req.raw);
  const isFallback = response.status === 200 && response.headers.get('Content-Type')?.includes('text/html');
  return isFallback ? fallback() : response;
}

// 門番（siteMode.ts）。回数の制限とルートより先に置く
app.use('*', async (c, next) => {
  const verdict = verdictOf(c.req.method, c.req.path, siteModeOf(c.env));
  const toHome = () => c.redirect(homeOf(c.req.path), 302);
  if (verdict === 'unavailable') return c.json(PREPARING, 503);
  if (verdict === 'static') return asset(c, toHome);
  // 入れない人には、道があることも見せない
  if (verdict === 'inside' && !(await canEnter(c))) return toHome();
  await next();
});

// 回数の制限。ルートより先に置く
app.use('/auth/*', rateLimit('LIMIT_AUTH', (c) => (isLoginNavigation(c.req.method, c.req.path) ? loginPageWithError(c.req.query('next'), 'login_limited') : null)));
app.post('/auth/passkey/recovery', rateLimit('LIMIT_RECOVERY'));
app.use('/api/account/*', rateLimit('LIMIT_ACCOUNT'));
app.use('/api/signup/*', rateLimit('LIMIT_ACCOUNT'));
app.use('/api/review/*', rateLimit('LIMIT_ACCOUNT'));
app.post('/api/want', rateLimit('LIMIT_WANT'));

app.route('/api/account', account);
app.route('/api/review', review);
app.route('/api/want', want);
app.route('/api', me);
app.route('/auth', auth);
app.route('/auth/google', google);
app.route('/auth/signup', signup);
app.route('/auth/passkey', passkey);
app.get('/api/signup/handle-check', publicHandleCheck);
app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

app.route('/', files);
app.get('/llms.txt', (c) => c.text(LLMS_TXT));
app.get('/sitemap.xml', renderSitemap);

/** 画面。日本語は言語のない道、英語は /en の下。描き方は同じで、言語は道から決まる。 */
const PAGES: [path: string, render: (c: Context<App>) => Response | Promise<Response>][] = [
  ['/', renderHome],
  ['/welcome', renderWelcomePage],
  ['/home', renderHubPage],
  ['/make', renderMakePage],
  ['/requests', renderRequestsPage],
  ['/requests/:id', renderRequestPage],
  ['/made', renderMadePage],
  ['/made/:slug', renderMadeItemPage],
  ['/products', renderProductsPage],
  ['/products/:id', renderProductPage],
  ['/login', renderLoginPage],
  ['/signup', renderSignupPage],
  ['/account', renderAccountPage],
  ['/account/delete', renderAccountPage],
  ['/admin', renderOpsPage],
  ['/admin/wants', renderWantsPage],
  ['/admin/products', renderProductsAdminPage],
  ['/privacy', renderPrivacyPage],
  ['/about', renderAboutPage],
  ['/terms', renderTermsPage],
];
for (const [path, render] of PAGES) {
  app.get(path, render);
  app.get(path === '/' ? '/en' : `/en${path}`, render);
}
app.get('/en/', (c) => c.redirect(`/en${new URL(c.req.url).search}`, 301));

app.all('*', (c) => asset(c, () => renderNotFound(c)));

app.onError((error, c) => {
  logError('internal_error', { route: routeKind(c.req.path), type: errorType(error) });
  if (isLoginNavigation(c.req.method, c.req.path)) return c.redirect(loginPageWithError(c.req.query('next'), 'login_failed'));
  return c.json({ error: 'internal_error' }, 500);
});
