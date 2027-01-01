// 全員に出す形のサーバー。だれに、どの道が開くか。

import { expect, test } from '@playwright/test';

const get = (path: string) => fetch(new URL(path, test.info().project.use.baseURL!), { redirect: 'manual' });

test('ログインしていない人にも、登録の画面は開く（中の道は room.live.spec.ts）', async () => {
  for (const path of ['/signup', '/en/signup']) expect((await get(path)).status, path).toBe(200);
});

test('運営の画面と口は、ないのと同じ。前のサイトの道は閉じたまま', async () => {
  for (const path of ['/admin', '/admin/wants', '/admin/products', '/products/none', '/made/none', '/api/review/products']) expect((await get(path)).status, path).toBe(404);
  for (const path of ['/p/abc', '/c/someone', '/new']) expect((await get(path)).headers.get('location'), path).toBe('/');
  expect((await get('/api/works')).status).toBe(503);
});

test('sitemap は、だれでも開ける画面だけを、両方の言語で載せる', async () => {
  const sitemap = await (await get('/sitemap.xml')).text();
  const paths = [...sitemap.matchAll(/<loc>https:\/\/ludion\.ai([^<]*)<\/loc>/g)].map(([, path]) => path);
  for (const path of ['/', '/made', '/made/lamp', '/about', '/en/made']) expect(paths, path).toContain(path);
  expect(sitemap).not.toMatch(/\/(?:home|requests|account|admin|make|products|welcome|p)[/<]/);
  for (const path of paths) expect((await get(path)).status, path).toBe(200);
});
