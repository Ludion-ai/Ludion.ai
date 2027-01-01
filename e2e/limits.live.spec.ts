// 回数の制限（worker/rateLimit.ts、limitKey.ts）。数は wrangler.jsonc の ratelimits。

import { expect, test, type APIResponse } from '@playwright/test';
import { createHmac, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { limitKey, limitSubject } from '../worker/limitKey';

const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
const LIMIT_AUTH = Number(/"name": "LIMIT_AUTH"[^\n]*"limit": (\d+)/.exec(config)![1]);

/** ほかのテストと鍵が重ならない、使い捨ての IP。 */
const uniqueIp = () => `${randomInt(1, 224)}.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;

/** 窓の変わり目をまたいでも見つかるよう、上限の2倍と少しまで送り、最初に 429 が返った番目を返す。 */
async function firstLimited(send: (index: number) => Promise<APIResponse>) {
  for (let index = 0; index < LIMIT_AUTH * 2 + 2; index += 1) if ((await send(index)).status() === 429) return index;
  throw new Error(`${LIMIT_AUTH * 2 + 2} 回送っても 429 が返らなかった`);
}

test('/auth/*：上限を超えると、fetch で呼ぶ道は 429、人が開く道はログインの画面へ', async ({ request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const ip = uniqueIp();
  const logout = () => request.post('/auth/logout', { headers: { 'CF-Connecting-IP': ip, Origin: origin } });
  expect(await firstLimited(logout)).toBeGreaterThanOrEqual(LIMIT_AUTH);
  for (const [path, location] of [
    ['/auth/github/callback?state=x&code=y', '/login?error=login_limited'],
    ['/auth/google/callback?state=x&code=y', '/login?error=login_limited'],
    ['/auth/github?next=/make', `/login?next=${encodeURIComponent('/make')}&error=login_limited`],
    ['/auth/google?next=/en/make', `/en/login?next=${encodeURIComponent('/en/make')}&error=login_limited`],
  ]) {
    const response = await request.get(path, { headers: { 'CF-Connecting-IP': ip }, maxRedirects: 0 });
    expect(response.status(), path).toBe(302);
    expect(response.headers().location, path).toBe(location);
  }
});

test('IPv6 は /64 までを1人と見なす', async ({ request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const prefix = `2001:db8:${randomInt(0x10000).toString(16)}:${randomInt(0x10000).toString(16)}`;
  const index = await firstLimited((i) => request.post('/auth/logout', { headers: { 'CF-Connecting-IP': `${prefix}::${(i + 1).toString(16)}`, Origin: origin } }));
  expect(index).toBeGreaterThanOrEqual(LIMIT_AUTH);
  expect(limitSubject('203.0.113.7')).toBe('203.0.113.7');
  expect(limitSubject('2001:DB8:1:2:3:4:5:6')).toBe('2001:db8:1:2::/64');
  expect(limitSubject('2001:db8::1')).toBe('2001:db8:0:0::/64');
  expect(limitSubject('::1')).toBe('0:0:0:0::/64');
});

test('数える鍵：秘密の値と UTC の日で作った HMAC。日が変わると鍵も変わる', async () => {
  const at = (time: string, ip = '203.0.113.7', secret = 'test-secret') => limitKey(ip, secret, new Date(time));
  const key = await at('2026-11-09T12:00:00Z');
  // 実装の外（Node の crypto）で同じ値を作る
  expect(key).toBe(createHmac('sha256', 'test-secret').update('2026-11-09|203.0.113.7').digest('hex'));
  expect(await at('2026-11-09T23:59:59.999Z')).toBe(key);
  expect(await at('2026-11-10T00:00:00Z')).not.toBe(key);
  expect(await at('2026-11-09T12:00:00Z', '203.0.113.8')).not.toBe(key);
  expect(await at('2026-11-09T12:00:00Z', '203.0.113.7', 'other')).not.toBe(key);
});
