// GitHub のログインとセッションの守り。手元の偽の GitHub（scripts/fake-github.mjs）で通す。
// 1つのテストごとに別の人でログインするので、互いの行に触らない。

import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createHash, randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { flowCookies } from './visitor';
import { d1, quote, stateDir } from './db';

const FAKE_GITHUB = `http://localhost:${process.env.LD_TEST_GITHUB_PORT}`;
const RETRY = '/login?error=login_retry';

const ownOrigin = () => new URL(test.info().project.use.baseURL!).origin;
const newLogin = (label: string) => `${label}-${randomBytes(5).toString('hex')}`;

const userRow = async (login: string) =>
  (
    await d1<{ id: string; handle: string; display_name: string | null; avatar_url: string; subject: string; label: string }>(
      `SELECT u.id, u.handle, u.display_name, u.avatar_url, i.subject, i.label FROM users u JOIN identities i ON i.user_id = u.id WHERE i.provider = 'github' AND i.label = ${quote(login)}`,
    )
  )[0];

const countRows = async (table: 'likes' | 'bookmarks' | 'sessions', userId: string, workId?: string) => {
  const where = workId ? ` AND work_id = ${quote(workId)}` : '';
  return (await d1<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ${quote(userId)}${where}`))[0].n;
};

/** ブラウザではない訪問者。cookie の見出しをそのまま確かめるため、自分で持つ。 */
class Visitor {
  cookies = new Map<string, string>();
  /** いちばん新しい応答の Set-Cookie の生の行 */
  lastSetCookie: string[] = [];

  async fetch(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (this.cookies.size) headers.set('Cookie', [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    const response = await fetch(new URL(path, ownOrigin()), { redirect: 'manual', ...init, headers });
    this.lastSetCookie = response.headers.getSetCookie();
    for (const line of this.lastSetCookie) {
      const [pair] = line.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (value === '' || /max-age=0/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return response;
  }

  post(path: string, origin: string | null = ownOrigin()) {
    return this.fetch(path, { method: 'POST', headers: origin === null ? {} : { Origin: origin } });
  }

  /** ログインの最初の一歩。GitHub へ送られる URL を返す。 */
  async startLogin(next = '/') {
    const response = await this.fetch(`/auth/github?next=${encodeURIComponent(next)}`);
    expect(response.status).toBe(302);
    return new URL(response.headers.get('location')!);
  }

  /** ログインを最後まで通す。callback の応答を返す。 */
  async login(login: string, { next = '/', name }: { next?: string; name?: string } = {}) {
    const authorize = await this.startLogin(next);
    authorize.searchParams.set('login_as', login);
    if (name) authorize.searchParams.set('name_as', name);
    const back = await fetch(authorize, { redirect: 'manual' });
    return this.fetch(back.headers.get('location')!);
  }

  async me() {
    return (await this.fetch('/api/me')).json();
  }
}

async function loggedIn(login: string) {
  const visitor = new Visitor();
  const response = await visitor.login(login);
  expect(response.status).toBe(302);
  return visitor;
}

/** 偽の GitHub に「この人でログインする」と伝える。 */
async function signInAs(context: BrowserContext, login: string) {
  await context.addCookies([{ name: 'fake_user', value: login, url: FAKE_GITHUB }]);
}

/** ブラウザでログインして、path を開く。 */
async function openLoggedIn(page: Page, login: string, path = '/home') {
  await signInAs(page.context(), login);
  await page.goto(`/auth/github?next=${encodeURIComponent(path)}`);
  await expect(page).toHaveURL(path);
}

// ---------------------------------------------------------------- 戻り先

test.describe('next（自分のサイトの外へ戻らない）', () => {
  const FOREIGN = [
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '\\/evil.example',
    '\\\\evil.example',
    '///evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    '\t//evil.example',
    '/.//evil.example',
    '/x/..//evil.example',
    'http:evil.example',
    'javascript:alert(1)',
    'evil.example',
    '',
    `/${'a'.repeat(1100)}`,
  ];

  for (const next of FOREIGN) {
    test(`Worker：${JSON.stringify(next.slice(0, 24))} は「/」へ戻る`, async () => {
      const response = await new Visitor().login(newLogin('next'), { next });
      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('/');
    });
  }

  for (const next of ['https://evil.example', '//evil.example', '/\\evil.example']) {
    test(`ブラウザ：${next} を入れても、自分のサイトに戻る`, async ({ page, context }) => {
      await signInAs(context, newLogin('next-browser'));
      const evil: string[] = [];
      await context.route((url) => url.hostname.endsWith('evil.example'), async (route) => {
        evil.push(route.request().url());
        await route.abort();
      });
      await page.goto(`/auth/github?next=${encodeURIComponent(next)}`);
      await expect(page).toHaveURL('/home');
      expect(new URL(page.url()).origin).toBe(ownOrigin());
      expect(evil).toEqual([]);
    });
  }

  test('戻り先は D1 にあり、cookie で書き換えられない', async () => {
    const visitor = new Visitor();
    const authorize = await visitor.startLogin('/p/x');
    visitor.cookies.set('ld_oauth_next', encodeURIComponent('//evil.example'));
    authorize.searchParams.set('login_as', newLogin('forged'));
    const back = await fetch(authorize, { redirect: 'manual' });
    const response = await visitor.fetch(back.headers.get('location')!);
    expect(response.headers.get('location')).toBe('/p/x');
  });

  for (const next of ['/', '/account/saved', '/made/lamp', '/?q=trail&c=mobile', '/c/seed_a', '/?q=%E6%97%A5%E6%9C%AC']) {
    test(`自分のパス ${next} には戻る`, async () => {
      const response = await new Visitor().login(newLogin('own'), { next });
      expect(response.headers.get('location')).toBe(next);
    });
  }

  test('next がなければ「/」', async () => {
    const visitor = new Visitor();
    const start = await visitor.fetch('/auth/github');
    const authorize = new URL(start.headers.get('location')!);
    authorize.searchParams.set('login_as', newLogin('none'));
    const back = await fetch(authorize, { redirect: 'manual' });
    expect((await visitor.fetch(back.headers.get('location')!)).headers.get('location')).toBe('/');
  });
});

// ---------------------------------------------------------------- OAuth の決まり

test.describe('GET /auth/github', () => {
  test('GitHub の画面へ送る。scope は付けず、state は256ビットの乱数', async () => {
    const visitor = new Visitor();
    const authorize = await visitor.startLogin('/p/x');
    expect(authorize.origin + authorize.pathname).toBe(`${FAKE_GITHUB}/login/oauth/authorize`);
    expect(authorize.searchParams.get('client_id')).toBe('fake-client-id');
    expect(authorize.searchParams.get('redirect_uri')).toBe(`${ownOrigin()}/auth/github/callback`);
    expect(authorize.searchParams.has('scope')).toBe(false);
    expect(authorize.searchParams.has('client_secret')).toBe(false);
    const state = authorize.searchParams.get('state')!;
    expect(state).toMatch(/^[0-9a-f]{64}$/);

    const other = await new Visitor().startLogin('/p/x');
    expect(other.searchParams.get('state')).not.toBe(state);
  });

  test('途中の状態は D1 に置き、cookie は乱数だけで、短い寿命（10分）の HttpOnly', async () => {
    const visitor = new Visitor();
    const authorize = await visitor.startLogin('/p/x');
    const line = visitor.lastSetCookie.find((cookie) => cookie.startsWith('ld_github_flow_'))!;
    const token = line.split(';')[0].split('=')[1];
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(token).not.toBe(authorize.searchParams.get('state'));
    const hash = createHash('sha256').update(token).digest('hex');
    const rows = await d1<{ kind: string; data: string; expires_at: number }>(`SELECT kind, data, expires_at FROM auth_flows WHERE token_hash = ${quote(hash)}`);
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('github');
    expect(JSON.parse(rows[0].data)).toEqual({ state: authorize.searchParams.get('state'), next: '/p/x', intent: 'login' });
    expect(rows[0].expires_at - Date.now()).toBeLessThanOrEqual(10 * 60 * 1000);
    expect(line).toMatch(/;\s*Max-Age=600(;|$)/i);
    expect(line).toMatch(/;\s*HttpOnly(;|$)/i);
    expect(line).toMatch(/;\s*Secure(;|$)/i);
    expect(line).toMatch(/;\s*SameSite=Lax(;|$)/i);
    expect(line).toMatch(/;\s*Path=\/auth\/github(;|$)/i);
  });
});

test.describe('GET /auth/github/callback', () => {
  test('state が違うと、ログインの画面へ戻す。セッションはできない', async () => {
    const visitor = new Visitor();
    const authorize = await visitor.startLogin();
    authorize.searchParams.set('login_as', newLogin('badstate'));
    const back = new URL((await fetch(authorize, { redirect: 'manual' })).headers.get('location')!);
    back.searchParams.set('state', 'f'.repeat(64));
    const response = await visitor.fetch(back.href);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(`/login?next=${encodeURIComponent('/')}&error=login_retry`);
    expect(visitor.cookies.has('ld_session')).toBe(false);
  });

  test('cookie がないと、ログインの画面へ戻す。セッションはできない', async () => {
    const visitor = new Visitor();
    const authorize = await visitor.startLogin();
    authorize.searchParams.set('login_as', newLogin('nocookie'));
    const back = (await fetch(authorize, { redirect: 'manual' })).headers.get('location')!;
    const stranger = new Visitor();
    const response = await stranger.fetch(back);
    // 行は残っているのに cookie がない。別のブラウザで戻った人に、開き直してもらう
    expect(response.headers.get('location')).toBe(`/login?next=${encodeURIComponent('/')}&error=login_open_browser`);
    expect(stranger.cookies.has('ld_session')).toBe(false);
  });

  test('state が URL になければ、ログインの画面へ戻す', async () => {
    const visitor = new Visitor();
    await visitor.startLogin();
    const response = await visitor.fetch('/auth/github/callback?code=abc');
    expect(response.headers.get('location')).toBe(`/login?next=${encodeURIComponent('/')}&error=login_retry`);
    expect(visitor.cookies.has('ld_session')).toBe(false);
  });

  test('同じ state は2回使えない', async () => {
    const visitor = new Visitor();
    const authorize = await visitor.startLogin();
    authorize.searchParams.set('login_as', newLogin('replay'));
    const back = (await fetch(authorize, { redirect: 'manual' })).headers.get('location')!;
    const saved = new Map(visitor.cookies);
    expect(flowCookies(saved, 'ld_github_flow')).toHaveLength(1);
    expect((await visitor.fetch(back)).headers.get('location')).toBe('/');
    // 途中の cookie は消えている
    expect(flowCookies(visitor.cookies, 'ld_github_flow')).toHaveLength(0);
    expect((await visitor.fetch(back)).headers.get('location')).toBe(RETRY);
    // cookie を元に戻しても、D1 の行がもうないので使えない
    const replay = new Visitor();
    replay.cookies = saved;
    expect((await replay.fetch(back)).headers.get('location')).toBe(RETRY);
    expect(replay.cookies.has('ld_session')).toBe(false);
  });

  test('code がないとき、GitHub が code を断ったときは、ログインの画面へ戻す。セッションはできない', async () => {
    const failed = `/login?next=${encodeURIComponent('/')}&error=login_failed`;
    const visitor = new Visitor();
    const state = (await visitor.startLogin()).searchParams.get('state')!;
    expect((await visitor.fetch(`/auth/github/callback?state=${state}`)).headers.get('location')).toBe(failed);

    const again = new Visitor();
    const stateAgain = (await again.startLogin()).searchParams.get('state')!;
    const response = await again.fetch(`/auth/github/callback?state=${stateAgain}&code=wrong`);
    expect(response.headers.get('location')).toBe(failed);
    expect(again.cookies.has('ld_session')).toBe(false);
  });

  test('応答は戻り先だけを教え、キャッシュさせない', async () => {
    const response = await new Visitor().login(newLogin('nocache'), { next: '/made/lamp' });
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('location')).toBe('/made/lamp');
  });
});

test.describe('セッションと D1', () => {
  test('ld_session に HttpOnly、Secure、SameSite=Lax、Path=/、30日。中身は256ビットの乱数', async () => {
    const visitor = await loggedIn(newLogin('cookie'));
    const line = visitor.lastSetCookie.find((cookie) => cookie.startsWith('ld_session='))!;
    expect(line).toMatch(/;\s*HttpOnly(;|$)/i);
    expect(line).toMatch(/;\s*Secure(;|$)/i);
    expect(line).toMatch(/;\s*SameSite=Lax(;|$)/i);
    expect(line).toMatch(/;\s*Path=\/(;|$)/i);
    expect(line).toMatch(/;\s*Max-Age=2592000(;|$)/i);
    expect(visitor.cookies.get('ld_session')).toMatch(/^[0-9a-f]{64}$/);
    // ログインの途中の cookie は消えている
    expect(flowCookies(visitor.cookies, 'ld_github_flow')).toHaveLength(0);
  });

  test('ブラウザにも同じ属性で入り、JS からは読めない', async ({ page, context }) => {
    await openLoggedIn(page, newLogin('browser-cookie'));
    const cookie = (await context.cookies()).find((item) => item.name === 'ld_session')!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.secure).toBe(true);
    expect(cookie.sameSite).toBe('Lax');
    expect(cookie.path).toBe('/');
    expect(await page.evaluate(() => document.cookie)).not.toContain('ld_session');
  });

  test('D1 にはトークンのハッシュだけがある。GitHub のトークンも cookie の値も、D1 のファイルのどこにもない', async () => {
    const login = newLogin('hash');
    const visitor = await loggedIn(login);
    const token = visitor.cookies.get('ld_session')!;
    const hash = createHash('sha256').update(token).digest('hex');

    const user = await userRow(login);
    const sessions = await d1<{ token_hash: string; user_id: string; expires_at: number }>(`SELECT * FROM sessions WHERE user_id = ${quote(user.id)}`);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].token_hash).toBe(hash);
    expect(sessions[0].token_hash).not.toBe(token);
    const days = (sessions[0].expires_at - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);

    const { tokens } = (await (await fetch(`${FAKE_GITHUB}/__tokens`)).json()) as { tokens: string[] };
    expect(tokens.length).toBeGreaterThan(0);

    const dir = join(stateDir(), 'v3/d1');
    const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    expect(files.length).toBeGreaterThan(0);
    const dump = Buffer.concat(files.map((entry) => readFileSync(join(entry.parentPath, entry.name)))).toString('latin1');
    // 探し方が正しいことの対照：ハッシュと login は見つかる
    expect(dump).toContain(hash);
    expect(dump).toContain(login);
    expect(dump).not.toContain(token);
    for (const github of tokens) expect(dump.includes(github), 'GitHub のトークン').toBe(false);
    expect(dump).not.toContain('gho_fake_');
    expect(dump).not.toContain('fake-client-secret');
    // 持たないと決めた情報も残らない
    expect(dump).not.toContain(`${login}@private.example`);
    expect(dump).not.toContain('Should Not Be Stored Inc');
  });

  test('持つのは決まった項目だけ。2回目のログインは同じ人で、手段の情報だけを新しくする', async () => {
    const login = newLogin('upsert');
    const first = new Visitor();
    await first.login(login, { name: 'First Name' });
    const row = await userRow(login);
    const [user] = await d1<Record<string, unknown>>(`SELECT * FROM users WHERE id = ${quote(row.id)}`);
    expect(Object.keys(user).sort()).toEqual(['avatar_url', 'created_at', 'display_name', 'handle', 'id', 'is_operator', 'site_url', 'x_url']);
    const [identity] = await d1<Record<string, unknown>>(`SELECT * FROM identities WHERE user_id = ${quote(row.id)}`);
    expect(Object.keys(identity).sort()).toEqual(['avatar_url', 'created_at', 'label', 'last_used_at', 'provider', 'subject', 'user_id']);
    expect(row.display_name).toBe('First Name');
    expect(row.handle).toBe(login.replace(/-/g, '_'));
    expect(row.avatar_url).toBe(`${FAKE_GITHUB}/avatars/${login}.svg`);
    expect(row.label).toBe(login);

    const second = new Visitor();
    await second.login(login, { name: 'Second Name' });
    const rows = await d1<{ id: string; display_name: string }>(`SELECT u.id, u.display_name FROM users u JOIN identities i ON i.user_id = u.id WHERE i.label = ${quote(login)}`);
    // 表示の名前は本人のもの。GitHub の名前で上書きしない
    expect(rows).toEqual([{ id: row.id, display_name: 'First Name' }]);
    // 別の端末のセッションは残る
    expect(await countRows('sessions', row.id)).toBe(2);
    expect((await first.me()).user).toEqual({ handle: row.handle, display_name: 'First Name', avatar_url: row.avatar_url, operator: false });
  });

  test('同じブラウザで2回ログインすると、前のセッションの行は消える', async () => {
    const login = newLogin('rotate');
    const visitor = await loggedIn(login);
    const before = visitor.cookies.get('ld_session');
    await visitor.login(login);
    expect(visitor.cookies.get('ld_session')).not.toBe(before);
    expect(await countRows('sessions', (await userRow(login)).id)).toBe(1);
  });

  test('切れたセッションは使えない', async () => {
    const login = newLogin('old');
    const visitor = await loggedIn(login);
    const user = await userRow(login);
    await d1(`UPDATE sessions SET expires_at = ${Date.now() - 1000} WHERE user_id = ${quote(user.id)}`);
    expect(await visitor.me()).toEqual({ user: null });
    expect((await visitor.post('/api/account/sessions/revoke-others')).status).toBe(401);
    // 次のログインで、切れた行は片付く
    await visitor.login(login);
    expect(await countRows('sessions', user.id)).toBe(1);
  });

  test('でたらめな cookie は、セッションにならない', async () => {
    const visitor = new Visitor();
    for (const value of ['abc', 'f'.repeat(64), "' OR 1=1 --"]) {
      visitor.cookies.set('ld_session', encodeURIComponent(value));
      expect(await visitor.me()).toEqual({ user: null });
    }
  });

  test('POST /auth/logout：行を消し、cookie を消す。古い cookie はもう使えない', async () => {
    const login = newLogin('logout');
    const visitor = await loggedIn(login);
    const old = visitor.cookies.get('ld_session')!;
    const response = await visitor.post('/auth/logout');
    expect(response.status).toBe(204);
    const line = visitor.lastSetCookie.find((cookie) => cookie.startsWith('ld_session='))!;
    expect(line).toMatch(/Max-Age=0/i);
    expect(line).toMatch(/;\s*Path=\/(;|$)/i);
    expect(await countRows('sessions', (await userRow(login)).id)).toBe(0);

    visitor.cookies.set('ld_session', old);
    expect(await visitor.me()).toEqual({ user: null });
  });

  test('POST /auth/logout：外の Origin からは 403 で、セッションは残る', async () => {
    const visitor = await loggedIn(newLogin('logout-origin'));
    for (const origin of ['https://evil.example', 'null', null]) {
      expect((await visitor.post('/auth/logout', origin)).status).toBe(403);
    }
    expect((await visitor.me()).user).not.toBeNull();
  });

  test('ログアウトは、ログインしていなくても 204', async () => {
    expect((await new Visitor().post('/auth/logout')).status).toBe(204);
  });
});

// ---------------------------------------------------------------- API

test.describe('GET /api/me', () => {
  test('ログインしていなければ { user: null }。private, no-store', async () => {
    const response = await new Visitor().fetch('/api/me');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user: null });
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });

  test('ログインしていれば本人の名前と絵だけ。内部の id は出さない', async () => {
    const login = newLogin('shape');
    const response = await (await loggedIn(login)).fetch('/api/me');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ user: { handle: login.replace(/-/g, '_'), display_name: `Name of ${login}`, avatar_url: `${FAKE_GITHUB}/avatars/${login}.svg`, operator: false } });
  });

  test('2人が同時に取っても、相手の情報が返らない', async () => {
    const logins = [newLogin('alice'), newLogin('bob')];
    const visitors = await Promise.all(logins.map((login) => loggedIn(login)));
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => visitors[i % 2].me()));
    results.forEach((result, i) => expect(result.user.handle).toBe(logins[i % 2].replace(/-/g, '_')));
  });
});
