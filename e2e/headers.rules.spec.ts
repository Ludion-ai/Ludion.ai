// 応答のヘッダーとキャッシュ。値はここに直に書く（実装の定数を読むと、実装を間違えてもテストが一緒に変わるため）。

import { expect, test, type APIResponse } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { applyCachePolicy, canonicalCacheUrl, shareOrigin } from '../worker/cachePolicy';

const NO_STORE = 'private, no-store';
const PAGE = 'public, max-age=0, s-maxage=60';
const LONG = 'public, max-age=31536000, immutable';

test.describe('守りのヘッダー', () => {
  function expectHeaders(label: string, response: APIResponse, html: boolean) {
    const headers = response.headers();
    expect(headers['x-content-type-options'], label).toBe('nosniff');
    expect(headers['strict-transport-security'], label).toBe('max-age=604800');
    expect(headers['content-security-policy'], label).toBe(html ? "frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'" : undefined);
    expect(headers['referrer-policy'], label).toBe(html ? 'strict-origin-when-cross-origin' : undefined);
    const denied = (headers['permissions-policy'] ?? '').split(/,\s*/);
    for (const feature of ['camera', 'microphone', 'geolocation', 'payment', 'usb']) expect(denied.includes(`${feature}=()`), `${label} ${feature}`).toBe(html);
  }

  test('画面：CSP、Referrer-Policy、Permissions-Policy。HEAD も同じ', async ({ request }) => {
    for (const path of ['/', '/en', '/login', '/privacy', '/about', '/terms', '/admin']) {
      const response = await request.get(path);
      expect(response.headers()['content-type'], path).toContain('text/html');
      expectHeaders(path, response, true);
      expectHeaders(`HEAD ${path}`, await request.head(path), true);
    }
  });

  test('API、転送、静的なファイル：nosniff と HSTS だけ', async ({ request }) => {
    const html = await (await request.get('/')).text();
    const script = /src="(\/assets\/index-[^"]+\.js)"/.exec(html)![1];
    const style = /href="(\/assets\/index-[^"]+\.css)"/.exec(html)![1];
    for (const path of ['/api/me', '/api/works', '/account', '/make', '/auth/github', script, style, '/robots.txt', '/sitemap.xml']) {
      expectHeaders(path, await request.get(path, { maxRedirects: 0 }), false);
    }
  });
});

test.describe('キャッシュ', () => {
  test('残すのは、だれにでも同じ物だけ（決まりのページ、sitemap、アバター、ハッシュの付いたファイル）', () => {
    const answer = (path: string, { method = 'GET', status = 200, headers = {} }: { method?: string; status?: number; headers?: Record<string, string> } = {}) => applyCachePolicy(new Response(null, { status, headers }), method, path).headers.get('Cache-Control');
    for (const path of ['/privacy', '/about', '/terms', '/en/terms', '/sitemap.xml']) expect(answer(path), path).toBe(PAGE);
    for (const path of ['/assets/index-abc.js', '/files/creators/x/avatar-0123456789ab.webp']) expect(answer(path), path).toBe(LONG);
    for (const path of ['/', '/en', '/login', '/account', '/home', '/make', '/products', '/made/lamp', '/api/me', '/auth/github', '/robots.txt', '/files/creators/x/other.webp', '/nothing']) expect(answer(path), path).toBe(NO_STORE);
    // GET と HEAD の 200 だけ。cookie を渡す応答と、道が自分で no-store を付けた応答は残さない
    expect(answer('/terms', { method: 'HEAD' })).toBe(PAGE);
    expect(answer('/terms', { method: 'POST' })).toBe(NO_STORE);
    expect(answer('/terms', { status: 404 })).toBe(NO_STORE);
    expect(answer('/terms', { headers: { 'Set-Cookie': 'a=b' } })).toBe(NO_STORE);
    expect(answer('/terms', { headers: { 'Cache-Control': 'private, no-store' } })).toBe(NO_STORE);
    // ないファイルには index.html（200）が返ることがあるので、HTML は残さない
    expect(answer('/assets/none.js', { headers: { 'Content-Type': 'text/html' } })).toBe(NO_STORE);
  });

  test('手元のサーバーの、実際の応答', async ({ request }) => {
    for (const path of ['/terms', '/en/privacy', '/sitemap.xml']) expect((await request.get(path)).headers()['cache-control'], path).toBe(PAGE);
    for (const path of ['/', '/login', '/api/me', '/robots.txt']) expect((await request.get(path)).headers()['cache-control'], path).toBe(NO_STORE);
  });

  test('知らない URL の値は外した URL へ送り直す（同じキャッシュに当てる）。UTM は残す', async ({ request }) => {
    const canon = (path: string, method = 'GET') => canonicalCacheUrl(method, new URL(path, 'https://ludion.ai'));
    expect(canon('/terms?x=1')).toBe('/terms');
    expect(canon('/terms?utm_source=x&fbclid=y')).toBe('/terms?utm_source=x');
    expect(canon('/terms?utm_source=x&utm_source=y')).toBe('/terms?utm_source=x');
    expect(canon('/terms?&')).toBe('/terms');
    expect(canon('/sitemap.xml?utm_source=x')).toBe('/sitemap.xml');
    expect(canon('/terms?x=1', 'HEAD')).toBe('/terms');
    for (const path of ['/terms', '/terms?utm_source=x', '/login?next=/home', '/auth/github?next=/', '/?x=1', '/api/me?x=1']) expect(canon(path), path).toBeNull();
    expect(canon('/terms?x=1', 'POST')).toBeNull();
    const response = await request.get('/terms?x=1', { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    expect(response.headers().location).toBe('/terms');
  });

  test('共有の絵の URL は、workers.dev で開かれても ludion.ai', () => {
    expect(shareOrigin('https://ludion-web.example.workers.dev/made/lamp')).toBe('https://ludion.ai');
    expect(shareOrigin('http://127.0.0.1:5173/made/lamp')).toBe('http://127.0.0.1:5173');
  });
});

test('Cloudflare の設定：要求ごとの自動の記録を切る。版ごとの URL を作らない', () => {
  /** 行の頭の // だけを落とす（値の中の // は残す）。 */
  const readJsonc = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  const site = readJsonc('../wrangler.jsonc');
  expect(site.observability).toEqual({ enabled: true, redact_query_string: true, logs: { enabled: true, invocation_logs: false }, traces: { enabled: false } });
  expect(site.preview_urls).toBe(false);
  expect(site.cache).toEqual({ enabled: true });
  expect(readJsonc('../www-redirect/wrangler.jsonc').observability).toEqual({ enabled: false });
});
