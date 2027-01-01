// ログに、要求と例外の中身を出さない。Worker を直に呼び、値がもれそうな所で失敗させて確かめる。

import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inspect } from 'node:util';
import { createServer } from 'vite';

type App = { request: (path: string, init: RequestInit, env: unknown) => Promise<Response> };
let app: App;
let close: () => Promise<void>;

test.beforeAll(async () => {
  const server = await createServer({
    root: join(import.meta.dirname, '..'),
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
    plugins: [
      {
        // React の描画は空にする
        name: 'stub-virtual',
        enforce: 'pre',
        resolveId: (id) => (id.startsWith('virtual:ludion/') ? `\0${id}` : undefined),
        load: (id) => (id.startsWith('\0virtual:ludion/') ? 'export const renderApp = () => null;' : undefined),
      },
    ],
  });
  ({ app } = (await server.ssrLoadModule('/worker/app.ts')) as { app: App });
  close = () => server.close();
});
test.afterAll(() => close());

/** ログに出たら困る合成の値。例外の中身、URL、見出し、バインドした値に入れて流す。 */
const LEAKS = { ip: '203.0.113.99', ua: 'ld-synthetic-ua', bearer: 'ld-synthetic-bearer', session: 'ld-synthetic-session', query: 'ld-synthetic-query', code: 'ld-synthetic-code', bound: 'ld-synthetic-bound-value' };
const TOKEN = 'a'.repeat(64);
const headers = { 'CF-Connecting-IP': LEAKS.ip, 'User-Agent': LEAKS.ua, Authorization: `Bearer ${LEAKS.bearer}`, Cookie: `ld_session=${TOKEN}; x=${LEAKS.session}; ld_github_flow_x=${TOKEN}` };
const leakyError = () => new Error(`SELECT ${LEAKS.bound} FROM x; ip=${LEAKS.ip} url=/?q=${LEAKS.query}`);

const pass = { limit: async () => ({ success: true }) };
const env = {
  GITHUB_CLIENT_ID: 'id',
  GITHUB_CLIENT_SECRET: 'secret',
  GITHUB_WEB_URL: 'https://github.invalid',
  GITHUB_API_URL: 'https://api.github.invalid',
  LIMIT_AUTH: pass,
  LIMIT_ACCOUNT: pass,
  LIMIT_RECOVERY: pass,
  LIMIT_WANT: pass,
  RATE_KEY_SECRET: LEAKS.bound,
  SITE_MODE: 'live',
  DB: {
    prepare: () => {
      throw leakyError();
    },
  },
};

const METHODS = ['debug', 'error', 'info', 'log', 'warn'] as const;

/** その要求の間にログに出たもの。決まった短い名前と、道の種類などの決まった値だけであることも確かめる。 */
async function logged(path: string, init: RequestInit = {}, over: object = {}) {
  const lines: string[] = [];
  const saved = METHODS.map((method) => [method, console[method]] as const);
  for (const method of METHODS) console[method] = (...args: unknown[]) => void lines.push(args.map((arg) => (typeof arg === 'string' ? arg : inspect(arg))).join(' '));
  let response: Response;
  try {
    response = await app.request(path, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } }, { ...env, ...over });
  } finally {
    for (const [method, original] of saved) console[method] = original;
  }
  for (const [name, value] of Object.entries(LEAKS)) expect(lines.join('\n'), `${name} がログに出ない`).not.toContain(value);
  for (const line of lines) expect(line).toMatch(/^[a-z_]+( [a-z_]+=[A-Za-z_]+)*$/);
  return { response, lines };
}

test('捕まえていない例外：名前と道の種類だけ。答えは 500 の JSON', async () => {
  const { response, lines } = await logged(`/api/me?q=${LEAKS.query}`);
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: 'internal_error' });
  expect(lines).toEqual(['internal_error route=api type=Error']);
});

test('GitHub のログインの失敗：コードとトークンを出さず、ログインの画面へ', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw leakyError();
  };
  // 途中の状態が合って、GitHub に聞くところまで進む
  const data = JSON.stringify({ state: 's', next: '/', intent: 'login' });
  const DB = { prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ token_hash: createHash('sha256').update(TOKEN).digest('hex'), data }] }), first: async () => ({ data }) }) }) };
  try {
    const { response, lines } = await logged(`/auth/github/callback?code=${LEAKS.code}&state=s`, {}, { DB });
    expect(response.headers.get('location')).toBe(`/login?next=${encodeURIComponent('/')}&error=login_failed`);
    expect(lines).toEqual(['github_failed route=auth']);
  } finally {
    globalThis.fetch = realFetch;
  }
  // D1 が失敗しても、JSON ではなくログインの画面へ
  const broken = await logged(`/auth/github/callback?code=${LEAKS.code}&state=s`);
  expect(broken.response.headers.get('location')).toBe('/login?error=login_failed');
  expect(broken.lines).toEqual(['internal_error route=auth type=Error']);
});

test('手段の設定がないときも、JSON ではなくログインの画面へ', async () => {
  for (const path of ['/auth/github?next=/make', '/auth/google?next=/make']) {
    const { response } = await logged(path, {}, { GITHUB_CLIENT_ID: '', GOOGLE_CLIENT_ID: '' });
    expect(response.headers.get('location'), path).toBe(`/login?next=${encodeURIComponent('/make')}&error=login_failed`);
  }
});

test.describe('回数の制限', () => {
  const post = (over: object, ip = LEAKS.ip) => logged('/api/want', { method: 'POST', headers: { 'CF-Connecting-IP': ip, Origin: 'https://evil.example' } }, over);

  test('束縛に渡すのは HMAC だけ。同じ人は同じ鍵、ほかの人は別の鍵', async () => {
    const keys: string[] = [];
    const recording = { limit: async ({ key }: { key: string }) => (keys.push(key), { success: true }) };
    for (const ip of [LEAKS.ip, LEAKS.ip, '203.0.113.100']) await post({ LIMIT_WANT: recording }, ip);
    for (const key of keys) expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  test('断られたら 429。束縛が壊れたときと、秘密の値がないときは、数えずに通す（生の IP で代わりに数えない）', async () => {
    expect((await post({ LIMIT_WANT: { limit: async () => ({ success: false }) } })).response.status).toBe(429);
    const broken = await post({
      LIMIT_WANT: {
        limit: async ({ key }: { key: string }) => {
          throw new Error(`limit failed for ${key} ${LEAKS.bound}`);
        },
      },
    });
    expect(broken.response.status).toBe(403);
    expect(broken.lines).toEqual(['rate_limit_failed binding=LIMIT_WANT route=api']);
    let called = 0;
    const missing = await post({ LIMIT_WANT: { limit: async () => ((called += 1), { success: false }) }, RATE_KEY_SECRET: undefined });
    expect(called).toBe(0);
    expect(missing.response.status).toBe(403);
    expect(missing.lines).toEqual(['rate_key_missing binding=LIMIT_WANT route=api']);
  });
});

test('console を直に使うのは worker/log.ts だけ', () => {
  const dir = join(import.meta.dirname, '../worker');
  const users = readdirSync(dir).filter((name) => name.endsWith('.ts') && /\bconsole\./.test(readFileSync(join(dir, name), 'utf8')));
  expect(users).toEqual(['log.ts']);
  // React の描画も Worker の中で動く
  expect(readFileSync(join(dir, '../src/entry-server.tsx'), 'utf8')).not.toMatch(/\bconsole\./);
});
