// 道の門番（worker/siteMode.ts）。サーバーを通さずに、決まりだけを確かめる。

import { expect, test } from '@playwright/test';
import { signupClosed, siteModeOf, verdictOf } from '../worker/siteMode';

const ID = 'a'.repeat(32);

test('SITE_MODE："live" のほかは、値がなくても、知らない値でも、準備中（閉じる側）', () => {
  expect(siteModeOf({ SITE_MODE: 'live' })).toBe('live');
  for (const SITE_MODE of ['soon', 'open', 'LIVE', '', undefined]) expect(siteModeOf({ SITE_MODE }), String(SITE_MODE)).toBe('soon');
});

test('いつも開く画面と、中の画面。一覧にない道は通さない', () => {
  for (const path of ['/', '/en', '/en/', '/login', '/en/login', '/account', '/account/delete', '/privacy', '/about', '/terms', '/en/terms', '/admin', '/admin/wants', '/admin/products', '/sitemap.xml', '/llms.txt', '/files/creators/a/b.webp']) {
    expect(verdictOf('GET', path), path).toBe('pass');
  }
  for (const path of ['/make', '/products', '/products/desk-clock', '/en/make', '/en/products/desk-clock', '/home', '/welcome', '/en/home', '/requests', `/requests/${ID}`, '/made', '/made/lamp', '/en/made/lamp']) {
    expect(verdictOf('GET', path), path).toBe('inside');
    expect(verdictOf('GET', path, 'live'), path).toBe('inside');
  }
  // 形の違う番号と名前は、中の道にしない。前のサイトの道も、知らない道と同じ
  for (const path of ['/requests/abc', '/requests/a/b', '/made/Lamp', '/made/a/b', '/products/UPPER', '/unknown', '/robots.txt', '/p/abc', '/en/p/abc', '/c/someone', '/new', '/saved', '/account/saved', '/admin/review', '/oauth/authorize', '/en/llms.txt']) {
    expect(verdictOf('GET', path), path).toBe('static');
    expect(verdictOf('GET', path, 'live'), path).toBe('static');
  }
});

test('API：一覧にある口だけを通す。前のサイトの口は 503', () => {
  for (const [method, path] of [
    ['GET', '/api/me'],
    ['POST', '/api/want'],
    ['GET', '/api/account'],
    ['POST', '/api/account/delete'],
    ['GET', '/api/account/wants'],
    ['DELETE', `/api/account/wants/${ID}`],
    ['GET', '/api/review/wants'],
    ['GET', '/api/review/wants.csv'],
    ['GET', '/api/review/examples.js'],
    ['GET', '/api/review/things/some-thing.shape'],
    ['GET', '/api/review/things/some-thing.inside'],
    ['POST', `/api/review/wants/${ID}/status`],
    ['POST', `/api/review/wants/${ID}/reply`],
    ['GET', '/api/review/products'],
    ['POST', '/api/review/products'],
    ['GET', '/auth/github'],
    ['POST', '/auth/logout'],
  ] as const) {
    expect(verdictOf(method, path), `${method} ${path}`).toBe('pass');
  }
  for (const [method, path] of [
    ['GET', '/api'],
    ['GET', '/api/works'],
    ['GET', '/api/v1'],
    ['POST', '/api/v1/works'],
    ['POST', '/api/me'],
    ['GET', '/api/want'],
    ['POST', '/api/review/wants'],
    ['POST', '/api/review/examples.js'],
    ['GET', '/api/review/examples/a.js'],
    ['POST', '/api/review/things/some-thing.shape'],
    ['GET', '/api/review/things/some-thing.js'],
    ['GET', '/api/review/things/a/b.shape'],
    ['GET', '/api/review/things/..%2Fexamples.shape'],
    ['GET', '/api/review/things'],
    ['GET', `/api/review/wants/${ID}/status`],
    ['POST', '/api/review/wants/abc/status'],
    ['GET', '/api/review/queue'],
    ['POST', '/mcp'],
    ['GET', '/mcp'],
    ['POST', '/oauth/token'],
    ['GET', '/.well-known/oauth-authorization-server'],
    ['GET', '/w/abc'],
    ['GET', '/p/abc/code'],
    ['GET', '/p/abc.json'],
    ['POST', '/'],
    ['POST', '/files/creators/a/b.webp'],
  ] as const) {
    expect(verdictOf(method, path), `${method} ${path}`).toBe('unavailable');
    expect(verdictOf(method, path, 'live'), `live ${method} ${path}`).toBe('unavailable');
  }
});

test('新しい登録の道は、全員に出したときだけ通す', () => {
  for (const [method, path] of [
    ['GET', '/signup'],
    ['GET', '/en/signup'],
    ['GET', '/auth/signup/pending'],
    ['POST', '/auth/signup/complete'],
    ['GET', '/api/signup/handle-check'],
  ] as const) {
    expect(verdictOf(method, path, 'live'), `live ${method} ${path}`).toBe('pass');
    expect(verdictOf(method, path), `soon ${method} ${path}`).not.toBe('pass');
  }
  expect(verdictOf('POST', '/api/signup/handle-check', 'live')).toBe('unavailable');
  expect(signupClosed({ SITE_MODE: 'live' })).toBe(false);
  expect(signupClosed({})).toBe(true);
});
