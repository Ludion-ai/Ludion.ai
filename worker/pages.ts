// 画面を Worker で描く。中身は React の木（src/）で、ここは「だれに、どの画面を、どの題で出すか」だけを決める。

import type { Context } from 'hono';
import { copyFor } from '../src/copies';
import { localeOfPath, localizedPath } from '../src/i18n';
import { MADE, madeOf } from '../src/made';
import { shareOrigin } from './cachePolicy';
import type { Env } from './env';
import { safeNext } from './loginFlow';
import { isGoogleAvailable, isPasskeyAvailable } from './methods';
import { getProduct, listProducts } from './products';
import { getSessionUser } from './session';
import { signupClosed, siteModeOf } from './siteMode';
import { renderDocument } from './ssr';

type PageContext = Context<{ Bindings: Env }>;

const copyOf = (c: PageContext) => copyFor(localeOfPath(c.req.path));

export const renderNotFound = (c: PageContext) =>
  renderDocument(c, { page: { kind: 'not-found' }, head: { title: copyOf(c).notFound.pageTitle }, status: 404 });

/** ログインの画面。ログイン済みなら戻り先へ。使える手段はサイトの設定で決まり、人では変わらない。キャッシュしない。 */
export async function renderLoginPage(c: PageContext): Promise<Response> {
  if (await getSessionUser(c)) {
    const next = c.req.query('next');
    return c.redirect(next ? safeNext(next) : localizedPath(localeOfPath(c.req.path), '/'));
  }
  return renderDocument(c, {
    page: { kind: 'login', methods: { google: isGoogleAvailable(c.env, c.req.url), passkey: isPasskeyAvailable(c.env, c.req.url) }, signupOpen: !signupClosed(c.env) },
    head: { title: copyOf(c).login.pageTitle },
  });
}

/** handle を選ぶ画面。中身はブラウザが読む（GET /auth/signup/pending）。パスキーを作るのは、できた後に回復のコードを見せるので、作ったページの中で進める。 */
export async function renderSignupPage(c: PageContext): Promise<Response> {
  if (await getSessionUser(c)) return c.redirect(localizedPath(localeOfPath(c.req.path), '/'));
  return renderDocument(c, { page: { kind: 'signup', methods: { passkey: isPasskeyAvailable(c.env, c.req.url) } }, head: { title: copyOf(c).signup.pageTitle } });
}

/** アカウントのページ。中身はブラウザが API で読む（GET /api/account など）。HTML は枠だけで、人によって変えない。 */
export async function renderAccountPage(c: PageContext): Promise<Response> {
  const user = await getSessionUser(c);
  if (!user) return c.redirect(`${localizedPath(localeOfPath(c.req.path), '/login')}?next=${encodeURIComponent(c.req.path)}`);
  // 準備中でも、運営には中の形で出す。このページはキャッシュしないので、人で変えてよい
  return renderDocument(c, { inside: user.isOperator === true, head: { title: copyOf(c).account.pageTitle } });
}

/** 欲しい物の一覧。運営だけ。ほかの人には、ないページと同じ 404。中身はブラウザが API で読む。 */
export async function renderWantsPage(c: PageContext): Promise<Response> {
  const user = await getSessionUser(c);
  if (!user?.isOperator) return renderNotFound(c);
  return renderDocument(c, { inside: true, head: { title: copyOf(c).wants.pageTitle } });
}

// ---- 中の画面。準備中は、道の手前（app.ts）で運営だけに絞ってある

/** 入口に見せる商品の数。 */
const SHELF_PREVIEW = 3;

/** 入口（LP）の中身。棚の先頭の商品を少しだけ見せる（運営が棚に並べたものだけ。なければ出さない）。 */
export const landingPage = async (c: PageContext) => ({ kind: 'landing' as const, products: (await listProducts(c.env.DB, localeOfPath(c.req.path))).slice(0, SHELF_PREVIEW) });

/**
 * ハブ。ログインした人の場所。ログインしていなければ、ログインの画面へ送る（終わったら戻る）。
 * HTML は人によって変えない（自分が頼んだ物は、載った後に /api/account/wants で読む）。棚は、ハブには並べない。
 * キャッシュの一覧（cachePolicy.ts）に入れないので、private, no-store になる。
 */
export async function renderHubPage(c: PageContext): Promise<Response> {
  // 人で答えが変わる（ログインした人には画面、していない人にはログインへの道）。共有のキャッシュに置かない
  if (!(await getSessionUser(c))) return toLogin(c, '/home');
  return renderDocument(c, { inside: true, page: { kind: 'hub' }, head: { title: copyOf(c).site.hub.pageTitle } });
}

/** 設計の絵（public/site）の絶対 URL。共有の絵（og:image）に使う。 */
const siteImageUrl = (c: PageContext, name: string) => `${shareOrigin(c.req.url)}/site/${name}-1200.webp`;

/** 本人だけの画面へ来た、ログインしていない人を、ログインの画面へ送る（終わったら、その画面へ戻る）。人で答えが変わるので、置かせない。 */
function toLogin(c: PageContext, path: string): Response {
  const locale = localeOfPath(c.req.path);
  c.header('Cache-Control', 'private, no-store');
  return c.redirect(`${localizedPath(locale, '/login')}?next=${encodeURIComponent(localizedPath(locale, path))}`, 302);
}

/**
 * 頼んだ物の一覧。本人だけの画面。HTML には、だれの物も入れない（載った後に /api/account/wants で読む）。
 * キャッシュの一覧（cachePolicy.ts）に入れないので、private, no-store になる。
 */
export async function renderRequestsPage(c: PageContext): Promise<Response> {
  if (!(await getSessionUser(c))) return toLogin(c, '/requests');
  return renderDocument(c, { inside: true, page: { kind: 'requests' }, head: { title: copyOf(c).site.requests.pageTitle } });
}

/**
 * 頼んだ物の1件。本人だけの画面。HTML と題には、頼んだ物の中身を入れない（番号は道にあるだけ）。
 * 中身は、載った後に /api/account/wants/:id で読む。自分の物でなければ、画面が「見つかりません」を出す（ほかの人の物があるかは、分からない）。
 */
export async function renderRequestPage(c: PageContext): Promise<Response> {
  const id = c.req.param('id') ?? '';
  if (!(await getSessionUser(c))) return toLogin(c, `/requests/${id}`);
  return renderDocument(c, { inside: true, page: { kind: 'request' }, head: { title: copyOf(c).site.requests.itemTitle } });
}

/** 作られた物の一覧。設計の絵の場所。中身は、コードの中の一覧（src/made.ts）。 */
export async function renderMadePage(c: PageContext): Promise<Response> {
  const text = copyOf(c).site.made;
  return renderDocument(c, { inside: true, page: { kind: 'made' }, head: { title: text.pageTitle, description: text.description, image: siteImageUrl(c, MADE[0].cover), path: '/made' } });
}

/** 作られた物の1件。一覧にない名前は、ないページ。共有の題と絵を HTML に入れる。 */
export async function renderMadeItemPage(c: PageContext): Promise<Response> {
  const item = madeOf(c.req.param('slug') ?? '');
  if (!item) return renderDocument(c, { inside: true, page: { kind: 'not-found' }, head: { title: copyOf(c).notFound.pageTitle }, status: 404 });
  const text = copyOf(c).site.made;
  return renderDocument(c, {
    inside: true,
    page: { kind: 'made-item', slug: item.slug },
    head: { title: text.itemTitle(text.items[item.slug].name), description: text.items[item.slug].about, image: siteImageUrl(c, item.cover), path: `/made/${item.slug}` },
  });
}

/** 入口（LP）を、ログインしている人にも見せる道。/ は、ログインしている人をハブへ送るため。検索には / を伝える。 */
export async function renderWelcomePage(c: PageContext): Promise<Response> {
  const { site } = copyFor(localeOfPath(c.req.path));
  return renderDocument(c, { inside: true, page: await landingPage(c), head: { title: site.landing.pageTitle, description: site.landing.description, path: '/' } });
}

/** 作る場所。欲しい物を言う所。中身はブラウザが作る。 */
export async function renderMakePage(c: PageContext): Promise<Response> {
  return renderDocument(c, { inside: true, head: { title: copyOf(c).site.make.pageTitle, description: copyOf(c).site.make.description } });
}

/** 商品の棚。並んでいる商品を HTML に入れる。 */
export async function renderProductsPage(c: PageContext): Promise<Response> {
  const products = await listProducts(c.env.DB, localeOfPath(c.req.path));
  return renderDocument(c, { inside: true, page: { kind: 'products', products }, head: { title: copyOf(c).site.products.pageTitle, description: copyOf(c).site.products.description } });
}

/** 商品の1つ。棚に並んでいなければ、ないページ。 */
export async function renderProductPage(c: PageContext): Promise<Response> {
  const product = await getProduct(c.env.DB, c.req.param('id') ?? '', localeOfPath(c.req.path));
  // ここへ来るのは中に入れる人だけ（worker/app.ts の門）。ない商品も、中の形のないページで返す
  if (!product) return renderDocument(c, { inside: true, page: { kind: 'not-found' }, head: { title: copyOf(c).notFound.pageTitle }, status: 404 });
  return renderDocument(c, { inside: true, page: { kind: 'product', product }, head: { title: copyOf(c).site.products.productTitle(product.name), description: product.tagline ?? undefined } });
}

/** 運営の画面の入口。運営だけ。ほかの人には、ないページと同じ 404。 */
export async function renderOpsPage(c: PageContext): Promise<Response> {
  const mode = siteModeOf(c.env);
  if (!(await getSessionUser(c))?.isOperator) return renderNotFound(c);
  // 入口に、たまっている数を出す（欲しい物、棚の商品、下書き）
  const [wants, products] = await c.env.DB.batch<{ n: number; listed: number | null }>([
    c.env.DB.prepare('SELECT COUNT(*) AS n, NULL AS listed FROM wants'),
    c.env.DB.prepare(`SELECT COUNT(*) AS n, SUM(status = 'listed') AS listed FROM products`),
  ]);
  const listed = products.results[0]?.listed ?? 0;
  const counts = { wants: wants.results[0]?.n ?? 0, listed, drafts: (products.results[0]?.n ?? 0) - listed };
  return renderDocument(c, { inside: true, page: { kind: 'ops', mode, counts }, head: { title: copyOf(c).site.ops.pageTitle } });
}

/** 商品の出し入れ。運営だけ。中身はブラウザが API で読む。 */
export async function renderProductsAdminPage(c: PageContext): Promise<Response> {
  if (!(await getSessionUser(c))?.isOperator) return renderNotFound(c);
  return renderDocument(c, { inside: true, head: { title: copyOf(c).site.ops.productsTitle } });
}

/** プライバシー。中身は React の木にあり、人によって変わらない。 */
export const renderPrivacyPage = (c: PageContext) =>
  renderDocument(c, {
    head: { title: copyOf(c).privacy.pageTitle, description: copyOf(c).privacy.description, path: '/privacy' },
  });

/** 運営者。 */
export const renderAboutPage = (c: PageContext) =>
  renderDocument(c, {
    head: { title: copyOf(c).about.pageTitle, description: copyOf(c).about.description, path: '/about' },
  });

/** 利用規約。 */
export const renderTermsPage = (c: PageContext) =>
  renderDocument(c, {
    head: { title: copyOf(c).terms.pageTitle, description: copyOf(c).terms.description, path: '/terms' },
  });
