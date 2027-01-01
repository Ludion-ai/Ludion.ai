// 全員に出す形のサーバー。だれに、どの道が開くか。

import { expect, test } from '@playwright/test';

const get = (path: string) => fetch(new URL(path, test.info().project.use.baseURL!), { redirect: 'manual' });

test('ログインしていない人：入口、作る、商品、登録は開く。ハブはログインへ送る', async () => {
  const home = await get('/');
  expect(home.status).toBe(200);
  // ログインしていない人の印（ログインした人の帯を、端末の控えでは出さない）
  expect(await home.text()).toContain('<html data-site="inside" data-anon lang="ja">');
  // / は人によって答えが違うので、共有のキャッシュに置かない
  expect(home.headers.get('cache-control')).toBe('private, no-store');
  for (const path of ['/make', '/products', '/en/make', '/en/products', '/welcome', '/en/welcome', '/signup', '/en/signup']) expect((await get(path)).status, path).toBe(200);
  for (const [path, login] of [
    ['/home', '/login?next=%2Fhome'],
    ['/en/home', '/en/login?next=%2Fen%2Fhome'],
  ]) {
    const hub = await get(path);
    expect(hub.status, path).toBe(302);
    expect(hub.headers.get('location'), path).toBe(login);
    expect(hub.headers.get('cache-control'), path).toBe('private, no-store');
  }
});

test('運営の画面と口は、ないのと同じ。前のサイトの道は閉じたまま', async () => {
  for (const path of ['/admin', '/admin/wants', '/admin/products', '/products/none', '/made/none', '/api/review/products']) expect((await get(path)).status, path).toBe(404);
  for (const path of ['/p/abc', '/c/someone', '/new']) expect((await get(path)).headers.get('location'), path).toBe('/');
  expect((await get('/api/works')).status).toBe(503);
});

test('sitemap は、入口の画面を両方の言語で載せる', async () => {
  const sitemap = await (await get('/sitemap.xml')).text();
  for (const path of ['/', '/make', '/products', '/about', '/en/make']) expect(sitemap, path).toContain(`<loc>https://ludion.ai${path}</loc>`);
  expect(sitemap).not.toMatch(/\/(?:home|requests|admin|p)[/<]/);
});
