// 画面を Worker で描く。中身は React の木（src/）で、ここは「だれに、どの画面を、どの題で出すか」だけを決める。

import type { Context } from 'hono';
import { copyFor } from '../src/copies';
import { localeOfPath, localizedPath } from '../src/i18n';
import type { PageData } from '../src/data/pages';
import { MADE, madeOf } from '../src/made';
import { MADE_FACTS } from '../src/made.data';
import { sizeText } from '../src/room/size';
import { shareOrigin } from './cachePolicy';
import type { Env } from './env';
import { safeNext } from './loginFlow';
import { isGoogleAvailable, isPasskeyAvailable } from './methods';
import { getProduct, listProducts } from './products';
import { getSessionUser } from './session';
import { signupClosed, siteModeOf } from './siteMode';
import { renderDocument, type PageHead } from './ssr';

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
  const head = { title: copyOf(c).account.pageTitle };
  // 準備中でも、運営には中の形で出す。このページはキャッシュしないので、人で変えてよい。中の形では、はじめの画面の上に、紙で出る
  const inside = user.isOperator || siteModeOf(c.env) === 'live';
  return inside ? renderRoom(c, head, { own: true }) : renderDocument(c, { head });
}

/** 欲しい物の一覧。運営だけ。ほかの人には、ないページと同じ 404。中身はブラウザが API で読む。 */
export async function renderWantsPage(c: PageContext): Promise<Response> {
  const user = await getSessionUser(c);
  if (!user?.isOperator) return renderNotFound(c);
  return renderDocument(c, { inside: true, head: { title: copyOf(c).wants.pageTitle } });
}

// ---- 中の画面（src/components/room）。準備中は、道の手前（app.ts）で運営だけに絞ってある

/**
 * 中の画面を描く。ページを読み直さずに、どの画面へも移れるように、棚の商品をいつも入れておく。
 * HTML は人によって変えない（自分の物は、載った後に /api/account/wants で読む）。
 * キャッシュの一覧（cachePolicy.ts）に入れないので、private, no-store になる。
 */
export async function renderRoom(c: PageContext, head: PageHead, { own = false, first = null }: Partial<Pick<PageData & { kind: 'room' }, 'own' | 'first'>> = {}): Promise<Response> {
  const products = await listProducts(c.env.DB, localeOfPath(c.req.path));
  return renderDocument(c, { inside: true, page: { kind: 'room', own, products, first }, head });
}

/** 作る。ログインした人の、はじめの画面。ログインしていなければ、ログインの画面へ送る（終わったら戻る）。 */
export async function renderHomePage(c: PageContext): Promise<Response> {
  if (!(await getSessionUser(c))) return toLogin(c, '/home');
  return renderRoom(c, { title: copyOf(c).room.home.pageTitle }, { own: true });
}

/** 前の道（入口、作る、商品の棚）を、今の画面へ送る。 */
export const moveTo = (path: string) => (c: PageContext) => c.redirect(localizedPath(localeOfPath(c.req.path), path), 302);

/** 設計の絵（public/site）の絶対 URL。共有の絵（og:image）に使う。 */
const siteImageUrl = (c: PageContext, name: string) => `${shareOrigin(c.req.url)}/site/${name}-1200.webp`;

/** 本人だけの画面へ来た、ログインしていない人を、ログインの画面へ送る（終わったら、その画面へ戻る）。人で答えが変わるので、置かせない。 */
function toLogin(c: PageContext, path: string): Response {
  const locale = localeOfPath(c.req.path);
  c.header('Cache-Control', 'private, no-store');
  return c.redirect(`${localizedPath(locale, '/login')}?next=${encodeURIComponent(localizedPath(locale, path))}`, 302);
}

/** わたしの物。本人だけの画面。 */
export async function renderMinePage(c: PageContext): Promise<Response> {
  if (!(await getSessionUser(c))) return toLogin(c, '/requests');
  return renderRoom(c, { title: copyOf(c).room.mine.pageTitle }, { own: true });
}

/**
 * 頼んだ物の部屋。本人だけの画面。HTML と題には、頼んだ物の中身を入れない（番号は道にあるだけ）。
 * 自分の物でなければ、画面が「見つかりません」を出す（ほかの人の物があるかは、分からない）。
 */
export async function renderRequestPage(c: PageContext): Promise<Response> {
  if (!(await getSessionUser(c))) return toLogin(c, `/requests/${c.req.param('id') ?? ''}`);
  return renderRoom(c, { title: copyOf(c).room.place.pageTitle }, { own: true });
}

/** 見つける。設計した物（src/made.ts）と、棚の商品。 */
export async function renderFindPage(c: PageContext): Promise<Response> {
  const text = copyOf(c).room.find;
  return renderRoom(c, { title: text.pageTitle, description: text.description, image: siteImageUrl(c, MADE[0].cover), path: '/made' });
}

/** 中の形の、ないページ。 */
const renderMissing = (c: PageContext) => renderDocument(c, { inside: true, page: { kind: 'not-found' }, head: { title: copyOf(c).notFound.pageTitle }, status: 404 });

/** 設計した物の部屋。一覧にない名前は、ないページ。共有の題と絵を HTML に入れる。 */
export async function renderMadePage(c: PageContext): Promise<Response> {
  const item = madeOf(c.req.param('slug') ?? '');
  if (!item) return renderMissing(c);
  const text = copyOf(c).room.made;
  const { name, about } = text.items[item.slug];
  return renderRoom(
    c,
    { title: text.itemTitle(name), description: about, image: siteImageUrl(c, item.cover), path: `/made/${item.slug}` },
    { first: { big: name, sub: sizeText(MADE_FACTS[item.slug].outer) } },
  );
}

/** 商品の部屋。棚に並んでいなければ、ないページ。 */
export async function renderProductPage(c: PageContext): Promise<Response> {
  const product = await getProduct(c.env.DB, c.req.param('id') ?? '', localeOfPath(c.req.path));
  if (!product) return renderMissing(c);
  return renderRoom(c, { title: copyOf(c).room.made.itemTitle(product.name), description: product.tagline ?? undefined }, { first: { big: product.name, sub: product.tagline ?? '' } });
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
  return renderDocument(c, { inside: true, page: { kind: 'ops', mode, counts }, head: { title: copyOf(c).ops.pageTitle } });
}

/** 商品の出し入れ。運営だけ。中身はブラウザが API で読む。 */
export async function renderProductsAdminPage(c: PageContext): Promise<Response> {
  if (!(await getSessionUser(c))?.isOperator) return renderNotFound(c);
  return renderDocument(c, { inside: true, head: { title: copyOf(c).ops.productsTitle } });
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
