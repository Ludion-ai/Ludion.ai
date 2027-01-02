// 準備中のサーバー（SITE_MODE が "soon"）。
// - 運営でない人：準備中のページ、決まりのページ、ログイン、退会だけ。ほかは / へ移すか 503
// - 運営：中の画面（作る、わたしの物、見つける、アカウント、運営の画面）。見本の流れは samples.soon.spec.ts
// 欲しい物の欄は want.soon.spec.ts、道の決まりは routes.rules.spec.ts

import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PEOPLE } from '../scripts/people.mjs';
import { copy } from '../src/copy';
import { copyEn } from '../src/copy.en';
import { keepLocal, loginAs } from './people';
import { runAxe } from './screen';
import { act, bar, big, withoutStage } from './room';
import { ownOrigin, Visitor } from './visitor';
import { d1 } from './db';

const WEB = join(import.meta.dirname, '..');
const FAKE_GITHUB = `http://localhost:${process.env.LD_TEST_GITHUB_PORT}`;

test.beforeEach(async ({ page }) => {
  await keepLocal(page);
});

/** 前からいる人としてログインした訪問者。 */
async function visitorOf(person: keyof typeof PEOPLE) {
  const visitor = new Visitor();
  const back = await loginAs(visitor, PEOPLE[person].login);
  expect(back.status).toBe(302);
  expect(visitor.cookies.has('ld_session')).toBe(true);
  return visitor;
}

/** ブラウザを、その訪問者と同じセッションにする。 */
async function signIn(page: Page, visitor: Visitor) {
  await page.context().addCookies([{ name: 'ld_session', value: visitor.cookies.get('ld_session')!, url: ownOrigin() }]);
}

const html = async (visitor: Visitor, path: string) => {
  const response = await visitor.fetch(path);
  return { response, body: await response.text() };
};

// ---------------------------------------------------------------- 運営でない人：準備中

test.describe('準備中（運営でない人）', () => {
  test('/ は準備中のページ。日本語と英語。キャッシュに置かない', async () => {
    const anonymous = new Visitor();
    const ja = await html(anonymous, '/');
    expect(ja.response.status).toBe(200);
    expect(ja.body).toContain('<html data-site="soon" lang="ja">');
    expect(ja.body).toContain(`<title>${copy.soon.pageTitle}</title>`);
    expect(ja.body).toContain('data-want');
    expect(ja.body).toContain(copy.soon.notice);
    expect(ja.body).not.toContain('data-landing');
    // 運営には別の中身を出すので、共有のキャッシュに置かない
    expect(ja.response.headers.get('Cache-Control')).toBe('private, no-store');

    const en = await html(anonymous, '/en');
    expect(en.response.status).toBe(200);
    expect(en.body).toContain('<html data-site="soon" lang="en">');
    expect(en.body).toContain(`<title>${copyEn.soon.pageTitle}</title>`);
    expect(en.body).toContain(copyEn.soon.notice);
    expect(en.response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  test('作品の道と、中の道は / へ移す（英語は /en へ）', async () => {
    const anonymous = new Visitor();
    for (const path of ['/p/seed-trail-guide', '/c/someone', '/new', '/signup', '/saved', '/account/saved', '/frame/seed-trail-guide', '/admin/review', '/make', '/products', '/products/desk-clock', '/no-such-page', '/products/UPPER']) {
      const response = await anonymous.fetch(path);
      expect(response.status, path).toBe(302);
      expect(response.headers.get('location'), path).toBe('/');
    }
    for (const path of ['/en/p/seed-trail-guide', '/en/make', '/en/products']) {
      const response = await anonymous.fetch(path);
      expect(response.status, path).toBe(302);
      expect(response.headers.get('location'), path).toBe('/en');
    }
  });

  test('API と MCP は 503（準備中と分かる JSON）', async () => {
    const anonymous = new Visitor();
    for (const [method, path] of [
      ['GET', '/api/works'],
      ['GET', '/api/v1'],
      ['GET', '/api/v1/works'],
      ['POST', '/api/v1/works'],
      ['POST', '/mcp'],
      ['POST', '/oauth/register'],
      ['GET', '/.well-known/oauth-authorization-server'],
      ['GET', '/w/seed-trail-guide'],
      ['GET', '/p/seed-trail-guide/code'],
    ] as const) {
      const response = await anonymous.fetch(path, { method });
      expect(response.status, `${method} ${path}`).toBe(503);
      expect(((await response.json()) as { error: string }).error, `${method} ${path}`).toBe('site_preparing');
    }
  });

  test('決まりのページ、ログインの画面、llms.txt、robots.txt、sitemap は開く。sitemap は / だけ', async () => {
    const anonymous = new Visitor();
    for (const path of ['/login', '/privacy', '/about', '/terms', '/en/privacy', '/robots.txt']) {
      expect((await anonymous.fetch(path)).status, path).toBe(200);
    }
    const llms = await html(anonymous, '/llms.txt');
    expect(llms.response.status).toBe(200);
    // 使い方は書かず、閉じていることだけを書く
    expect(llms.body).toContain('503');
    expect(llms.body).not.toContain('Authorization');
    const sitemap = await html(anonymous, '/sitemap.xml');
    expect(sitemap.response.status).toBe(200);
    // / と /en の2つだけ
    expect(sitemap.body.match(/<loc>[^<]*<\/loc>/g)?.map((loc) => new URL(loc.slice(5, -6)).pathname).sort()).toEqual(['/', '/en']);
    expect(sitemap.body).not.toContain('/p/');
  });

  test('決まりのページは、運営にも、ほかの人にも、同じ HTML（共有のキャッシュに置くので、人で変えない）', async () => {
    const anonymous = new Visitor();
    const operator = await visitorOf('operator');
    for (const path of ['/privacy', '/about', '/terms', '/en/privacy', '/en/about', '/en/terms']) {
      const seenByAnyone = await html(anonymous, path);
      const seenByOperator = await html(operator, path);
      expect(seenByAnyone.body, path).toContain('data-site="soon"');
      expect(seenByOperator.body, path).toBe(seenByAnyone.body);
    }
    // 人で変わる画面（ログイン、アカウント）は、キャッシュに置かない
    for (const path of ['/login', '/account']) {
      expect((await operator.fetch(path)).headers.get('Cache-Control'), path).toBe('private, no-store');
    }
  });

  test('本番に出したあとの確かめ（.github/workflows/deploy.yml）が見る物が、準備中のサーバーにある', async () => {
    const workflow = readFileSync(join(WEB, '.github/workflows/deploy.yml'), 'utf8');
    // 形は wrangler.jsonc から1行で読む。読み方が壊れると、出したあとの確かめが落ちる
    expect(workflow).toContain(`mode=$(grep -o '"SITE_MODE": *"[a-z]*"' wrangler.jsonc | grep -o '"[a-z]*"$' | tr -d '"')`);
    expect(readFileSync(join(WEB, 'wrangler.jsonc'), 'utf8').match(/"SITE_MODE": *"[a-z]*"/g)).toEqual(['"SITE_MODE": "soon"']);
    for (const [path, text] of [['/', 'data-site="soon"'], ['/login', '<title>ログイン']]) {
      expect(workflow).toContain(`check https://ludion.ai${path} '${text}'`);
      expect((await html(new Visitor(), path)).body).toContain(text);
    }
  });

  test('新しい登録は止まる。行も増えない', async () => {
    const before = d1<{ n: number }>('SELECT COUNT(*) AS n FROM users')[0].n;
    const newcomer = new Visitor();
    const back = await loginAs(newcomer, 'soon-newcomer');
    expect(back.status).toBe(302);
    expect(back.headers.get('location')).toContain('error=signup_closed');
    expect(newcomer.cookies.has('ld_session')).toBe(false);
    expect(((await newcomer.me()) as { user: unknown }).user).toBeNull();
    // 名前を決めて作る道（/auth/signup/…）と、登録の画面も閉じる
    expect((await newcomer.post('/auth/signup/create', { handle: 'soon_newcomer' })).status).toBe(503);
    expect((await newcomer.fetch('/signup')).status).toBe(302);
    expect(d1<{ n: number }>('SELECT COUNT(*) AS n FROM users')[0].n).toBe(before);
  });

  test('ログインの画面は、新しい登録が止まっていることを知らせる', async ({ page }) => {
    await page.goto('/login?error=signup_closed');
    await expect(page.getByText(copy.login.signupClosed)).toBeVisible();
  });

  test('前からいる人はログインできる。見えるのは準備中のままで、中と運営の画面は開かない', async () => {
    const member = await visitorOf('member');
    const me = (await member.me()) as { user: { handle: string } | null };
    expect(me.user?.handle).toBe(PEOPLE.member.handle);
    expect((await member.fetch('/account')).status).toBe(200);
    expect((await member.fetch('/api/account')).status).toBe(200);

    const home = await html(member, '/');
    expect(home.body).toContain('<html data-site="soon" lang="ja">');
    expect(home.body).not.toContain('data-landing');
    for (const path of ['/make', '/products']) expect((await member.fetch(path)).status, path).toBe(302);
    for (const path of ['/admin', '/admin/wants', '/admin/products', '/api/review/wants', '/api/review/wants.csv', '/api/review/products']) {
      expect((await member.fetch(path)).status, path).toBe(404);
    }
    expect((await member.post('/api/review/products', { id: 'x', name: 'x' })).status).toBe(404);
    // 前のサイトの口（作品の一覧、AI の鍵の発行）は、もうない
    expect((await member.fetch('/api/account/works')).status).toBe(404);
    expect((await member.post('/api/account/ai-keys', {})).status).toBe(404);
  });

  test('退会できる（API）。人の行が消える', async () => {
    const leaver = await visitorOf('leaver');
    expect(d1(`SELECT id FROM users WHERE handle = '${PEOPLE.leaver.handle}'`)).toHaveLength(1);
    expect((await leaver.post('/api/account/delete')).status).toBe(204);
    expect(d1(`SELECT id FROM users WHERE handle = '${PEOPLE.leaver.handle}'`)).toHaveLength(0);
    expect(((await leaver.me()) as { user: unknown }).user).toBeNull();
  });

  test('退会できる（画面）。準備中のページから、アカウント、退会へ進める', async ({ page }) => {
    await signIn(page, await visitorOf('pageLeaver'));
    await page.goto('/');
    await page.locator('[data-soon-notice]').getByRole('link', { name: copy.soon.accountLink }).click();
    await expect(page).toHaveURL(/\/account$/);
    await page.goto('/account/delete');
    await page.getByRole('button', { name: copy.account.remove.confirm }).click();
    await expect.poll(() => d1(`SELECT id FROM users WHERE handle = '${PEOPLE.pageLeaver.handle}'`).length).toBe(0);
  });
});

// ---------------------------------------------------------------- 運営：中の画面（欲しい物の一覧と CSV は want.soon.spec.ts）

test.describe('運営', () => {
  test.beforeEach(async ({ page }) => {
    await withoutStage(page);
  });

  test('運営には中の画面が見える：作る、わたしの物、見つける、アカウント、運営の画面。共有のキャッシュに置かない', async ({ page }) => {
    const operator = await visitorOf('operator');
    for (const [path, to] of [
      // ログインした人の / は、/home へ移る
      ['/', '/home'],
      ['/en', '/en/home'],
      // 前の形の道は、今の画面へ
      ['/welcome', '/'],
      ['/make', '/'],
      ['/products', '/made'],
      ['/en/products', '/en/made'],
    ] as const) {
      const response = await operator.fetch(path);
      expect(response.status, path).toBe(302);
      expect(response.headers.get('location'), path).toBe(to);
      expect(response.headers.get('Cache-Control'), path).toBe('private, no-store');
    }
    for (const path of ['/home', '/requests', '/made', '/made/lamp', '/account', '/admin', '/admin/wants', '/admin/products', '/en/home', '/en/requests', '/en/made', '/en/account']) {
      const { response, body } = await html(operator, path);
      expect(response.status, path).toBe(200);
      expect(body, path).toContain('data-site="inside"');
      // HTML に、その人の物を入れない（名前も、頼んだ物も、載った後に API で読む）
      expect(body, path).not.toContain(PEOPLE.operator.handle);
      // 運営だけに出す中身を、共有のキャッシュに置かない
      expect(response.headers.get('Cache-Control'), path).toBe('private, no-store');
    }
    // 中でも、作品の道と API は閉じたまま
    expect((await operator.fetch('/p/seed-trail-guide')).status).toBe(302);
    expect((await operator.fetch('/api/works')).status).toBe(503);

    await signIn(page, operator);
    await page.goto('/');
    await expect(page).toHaveURL('/home');
    await expect(page.locator('h1')).toHaveText(copy.room.home.title);
    // 運営の画面へは、自分の紙から
    await page.getByRole('link', { name: copy.room.account, exact: true }).click();
    await page.getByRole('dialog', { name: copy.account.heading }).getByRole('link', { name: copy.room.you.ops }).click();
    await expect(page).toHaveURL('/admin');
    await expect(page.locator('[data-site-mode]')).toHaveAttribute('data-site-mode', 'soon');
  });

  test('準備中のページから、アカウント、ログインと進むと、運営は中に入る', async ({ page }) => {
    await page.context().addCookies([{ name: 'fake_user', value: PEOPLE.operator.login, url: FAKE_GITHUB }]);
    await page.goto('/');
    await expect(page.locator('[data-want]')).toBeVisible();
    await expect(page.locator('.room')).toHaveCount(0);
    await page.getByRole('contentinfo').getByRole('link', { name: copy.soon.account }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.getByRole('link', { name: copy.login.github }).click();
    // アカウントも、運営には中の形で出る：はじめの画面の上の、自分の紙
    await expect(page).toHaveURL('/account');
    await expect(page.getByRole('dialog', { name: copy.account.heading })).toContainText(PEOPLE.operator.handle);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL('/home');
    await expect(page.locator('h1')).toHaveText(copy.room.home.title);
    await expect(page.locator('[data-want]')).toHaveCount(0);
  });

  test('運営の画面から商品を置く：見つけると、運営の入口の数に出る', async ({ page }) => {
    const operator = await visitorOf('operator');
    const id = `e2e-form-${Date.now()}`;
    const name = `画面から置いた時計 ${id}`;
    const text = copy.ops.form;
    await signIn(page, operator);
    // 見本は出さず、本当に置いた物だけを見る
    await page.addInitScript(() => localStorage.setItem('ld-show-samples', '0'));
    await page.goto('/admin/products');
    // ふだん使わない欄は、しまってある
    const form = page.locator('[data-product-form="new"]');
    await expect(form).toBeHidden();
    await page.getByText(text.add, { exact: true }).click();
    await form.getByLabel(text.id).fill(id);
    await form.getByLabel(text.name, { exact: true }).fill(name);
    await form.getByLabel(text.tagline, { exact: true }).fill('机の上で時を知る');
    await form.getByLabel(text.price).fill('6200');
    await form.getByText(text.english, { exact: true }).click();
    await form.getByLabel(text.nameEn).fill('A clock placed from the page');
    await form.getByRole('checkbox', { name: text.listed }).check();
    await form.getByRole('button', { name: text.save }).click();
    await expect(page.locator(`[data-product-row="${id}"]`)).toContainText(name);
    await expect(page.locator(`[data-product-row="${id}"]`)).toContainText(text.listedMark);
    expect(d1<Record<string, unknown>>(`SELECT * FROM products WHERE id = '${id}'`)[0]).toMatchObject({ name, tagline: '机の上で時を知る', price_yen: 6200, name_en: 'A clock placed from the page', status: 'listed' });

    const found = page.locator('.room-found h2');
    try {
      await page.goto('/made');
      await bar(page).fill(id);
      await expect(found).toHaveText(name);
      // 運営の入口の数
      const counts = d1<{ wants: number; listed: number; drafts: number }>(
        `SELECT (SELECT COUNT(*) FROM wants) AS wants, (SELECT COUNT(*) FROM products WHERE status = 'listed') AS listed, (SELECT COUNT(*) FROM products WHERE status <> 'listed') AS drafts`,
      )[0];
      await page.goto('/admin');
      await expect(page.locator('[data-count="products"]')).toHaveText(copy.ops.counts.products(counts.listed, counts.drafts));
      await expect(page.locator('[data-count="wants"]')).toHaveText(copy.ops.counts.wants(counts.wants));
    } finally {
      // ほかのテストのために、棚から下ろしておく（行は消さない）
      expect((await operator.post('/api/review/products', { id, name, status: 'draft' })).status).toBe(200);
    }
    await page.goto('/made');
    await bar(page).fill(id);
    await expect(found).toHaveText(copy.room.find.none);
  });

  test('商品の棚：運営が置いたものだけが並ぶ。下書きは見えない。英語は英語の名前', async ({ page }) => {
    const operator = await visitorOf('operator');
    const id = `e2e-lamp-${Date.now()}`;
    const draft = { id, name: '試しの照明', tagline: '机の上を照らす', body: '1行目\n\n2行目 <b>太字ではない</b>', price_yen: 4800, name_en: 'Trial lamp', tagline_en: 'Lights your desk', body_en: 'Line one', status: 'draft', sort: 1 };

    // 形の違うものは 400。ほかのサイトからは通さない
    expect((await operator.post('/api/review/products', { ...draft, id: 'Bad Id' })).status).toBe(400);
    expect((await operator.post('/api/review/products', { ...draft, name: '' })).status).toBe(400);
    expect((await operator.post('/api/review/products', { ...draft, price_yen: -5 })).status).toBe(400);
    expect((await operator.post('/api/review/products', draft, 'https://example.com')).status).toBe(403);

    expect((await operator.post('/api/review/products', draft)).status).toBe(200);
    expect((await html(operator, '/made')).body).not.toContain(id);
    expect((await operator.fetch(`/products/${id}`)).status).toBe(404);
    const all = (await (await operator.fetch('/api/review/products')).json()) as { products: { id: string; status: string }[] };
    expect(all.products.find((product) => product.id === id)?.status).toBe('draft');

    expect((await operator.post('/api/review/products', { ...draft, status: 'listed' })).status).toBe(200);
    const shelf = await html(operator, '/made');
    expect(shelf.body).toContain(`/products/${id}`);
    expect(shelf.body).toContain('試しの照明');
    const english = await html(operator, `/en/products/${id}`);
    expect(english.response.status).toBe(200);
    expect(english.body).toContain('Trial lamp');

    await signIn(page, operator);
    await page.goto(`/products/${id}`);
    await expect(big(page)).toHaveText('試しの照明');
    // まだ買えないことを、はっきり書く。注文や支払いのボタンはない
    await expect(act(page)).toContainText(copy.room.shown.notYet);
    await expect(act(page).getByRole('button')).toHaveText([copy.room.shown.ask]);
    await page.getByRole('button', { name: copy.room.more }).click();
    const facts = page.getByRole('dialog', { name: copy.room.more });
    await expect(facts).toContainText('<b>太字ではない</b>');
    await expect(facts.locator('b')).toHaveCount(0);

    // 運営の画面で棚から下ろす（消すボタンはない）
    await page.goto('/admin/products');
    const row = page.locator(`[data-product-row="${id}"]`);
    await row.getByRole('button', { name: copy.ops.form.edit }).click();
    await row.getByRole('checkbox').uncheck();
    await row.getByRole('button', { name: copy.ops.form.save }).click();
    await expect(row.getByRole('status')).toHaveText(copy.ops.form.saved);
    expect(d1<{ status: string }>(`SELECT status FROM products WHERE id = '${id}'`)[0].status).toBe('draft');
    expect((await operator.fetch(`/products/${id}`)).status).toBe(404);
  });

  test('商品の表に、人や注文につながる列はない', () => {
    const columns = d1<{ name: string }>('PRAGMA table_info(products)').map(({ name }) => name);
    expect(columns).toEqual(['id', 'name', 'tagline', 'body', 'price_yen', 'name_en', 'tagline_en', 'body_en', 'status', 'sort', 'created_day', 'updated_day']);
  });
});

test.describe('見た目の決まり（準備中のページと、中の画面）', () => {
  /** axe-core の critical と serious、横へのはみ出し、h1 の数を確かめる。 */
  async function check(page: Page, path: string, width: number) {
    await page.goto(path);
    await expect(page.locator('h1'), `${width} ${path}`).toHaveCount(1);
    expect(await runAxe(page), `${width} ${path}`).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${width} ${path}`).toBeLessThanOrEqual(0);
  }

  for (const { width, height } of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    test(`幅${width}：準備中のページ、ログイン、決まりのページ`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      for (const path of ['/', '/en', '/login', '/privacy']) await check(page, path, width);
    });

    test(`幅${width}：中の画面（作る、わたしの物、見つける、運営の画面、アカウント、退会）`, async ({ page }) => {
      test.setTimeout(120_000);
      await withoutStage(page);
      await page.setViewportSize({ width, height });
      await signIn(page, await visitorOf('operator'));
      for (const path of ['/home', '/en/home', '/requests', '/en/requests', '/made', '/en/made', '/admin', '/admin/wants', '/admin/products', '/account', '/account/delete']) {
        await check(page, path, width);
      }
    });
  }
});
