// 頼んだ物の持ち主、運営の返事、新しい登録。live のサーバーで流す（scripts/test-server.mjs）。画面は room.live.spec.ts。
// - ログインして送った物にだけ、その人の id が付く。読めるのは本人だけ。取り消せる。退会で消える
// - 進み具合と返事を書けるのは、運営だけ。運営の一覧に、だれの物かは出ない
// - 新しい登録は、live では開く（準備中のサーバーで止まることは site.soon.spec.ts）

import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { PEOPLE } from '../scripts/people.mjs';
import { copy } from '../src/copy';
import { WANT_STATUSES } from '../worker/wantRules';
import { keepLocal, loginAs, signInAs, signInOperator } from './people';
import { checkScreen } from './screen';
import { Visitor, ownOrigin } from './visitor';
import { ask, clear, d1, detail, mark, ownWants, quote, reply, send, today, visitorOf } from './wants';

const FAKE_GOOGLE = `http://localhost:${process.env.LD_TEST_GOOGLE_PORT}`;
const userId = (person: keyof typeof PEOPLE) => `soon-user-${PEOPLE[person].handle}`;
/** 取り消す。origin を変えると、ほかのサイトからの要求になる */
const cancel = (visitor: Visitor, id: string, origin: string | null = ownOrigin()) => visitor.fetch(`/api/account/wants/${id}`, { method: 'DELETE', headers: origin ? { Origin: origin } : {} });

test.beforeEach(async ({ page }) => {
  await keepLocal(page);
});

// ---------------------------------------------------------------- 頼んだ物の持ち主
test.describe('頼んだ物の持ち主', () => {
  test('ログインして送った物にだけ、その人の id が付く。ログインしていない人の物には付かない', async () => {
    const member = await visitorOf('member');
    await clear(member);
    const own = mark('own');
    const anonymous = mark('anonymous');
    const linked = await send(member, { want: own });
    expect(linked.status).toBe(201);
    expect(await linked.json()).toEqual({ ok: true, kept: true });
    const loose = await send(new Visitor(), { want: anonymous });
    expect(loose.status).toBe(201);
    expect(await loose.json()).toEqual({ ok: true });
    expect(d1(`SELECT user_id, status FROM wants WHERE want = ${quote(own)}`)).toEqual([{ user_id: userId('member'), status: 'received' }]);
    expect(d1(`SELECT user_id, status FROM wants WHERE want = ${quote(anonymous)}`)).toEqual([{ user_id: null, status: 'received' }]);
    // 置くのは id だけ。名前、IP、UA の列はない
    expect(d1<{ name: string }>('PRAGMA table_info(wants)').map((column) => column.name)).toEqual(['id', 'want', 'why', 'now_doing', 'price_yen', 'x_handle', 'lang', 'created_day', 'user_id', 'status', 'reply', 'reply_day', 'status_day']);
    await clear(member);
  });

  test('読めるのは本人だけ。返すのは、id、欲しい物、送った日、進み具合と、進み具合が変わった日、返事が届いた日だけ（返事の文は返さない）。人で変わるので、キャッシュに置かない', async () => {
    const member = await visitorOf('member');
    const other = await visitorOf('pageLeaver');
    await clear(member);
    await clear(other);
    const mine = mark('mine');
    const theirs = mark('theirs');
    expect((await send(member, { want: mine, why: '理由', price_yen: 1200, x_handle: 'someone' })).status).toBe(201);
    expect((await send(other, { want: theirs })).status).toBe(201);

    // ログインしていない人には 401
    expect((await new Visitor().fetch('/api/account/wants')).status).toBe(401);
    expect((await cancel(new Visitor(), 'a'.repeat(32))).status).toBe(401);
    const response = await member.fetch('/api/account/wants');
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    const { wants } = (await response.json()) as { wants: Record<string, unknown>[] };
    expect(wants).toHaveLength(1);
    // なぜ、値段、X のハンドル、返事の文は、1件の口でだけ返す
    expect(Object.keys(wants[0]).sort()).toEqual(['created_day', 'id', 'reply_day', 'status', 'status_day', 'want']);
    expect(wants[0]).toMatchObject({ want: mine, status: 'received', status_day: null, reply_day: null });
    expect(JSON.stringify(wants)).not.toContain(theirs);
    expect((await ownWants(other)).map((row) => row.want)).toEqual([theirs]);

    // ほかの人の物は取り消せない（ないのと同じ 404）。行は残る
    const theirId = (await ownWants(other))[0].id;
    expect((await cancel(member, theirId)).status).toBe(404);
    expect((await cancel(member, 'not-an-id')).status).toBe(404);
    expect(d1(`SELECT id FROM wants WHERE id = ${quote(theirId)}`)).toHaveLength(1);
    // ほかのサイトからの DELETE は 403
    expect((await cancel(other, theirId, 'https://evil.example')).status).toBe(403);
    expect((await cancel(other, theirId, null)).status).toBe(403);
    // 本人は取り消せる。行が消える
    expect((await cancel(other, theirId)).status).toBe(204);
    expect(d1(`SELECT id FROM wants WHERE id = ${quote(theirId)}`)).toEqual([]);
    expect((await cancel(other, theirId)).status).toBe(404);
    await clear(member);
  });

  test('進み具合は、運営だけが変えられる。本人の口に、そのまま出る。運営の一覧と CSV に、だれの物かは出ない', async () => {
    const member = await visitorOf('member');
    const operator = await visitorOf('operator');
    await clear(member);
    const want = mark('status');
    expect((await send(member, { want })).status).toBe(201);
    const [{ id }] = await ownWants(member);
    const setStatus = (visitor: Visitor, target: string, status: unknown) => visitor.post(`/api/review/wants/${target}/status`, { status });

    // 運営でない人（本人も）は変えられない：ないのと同じ 404
    expect((await setStatus(member, id, 'shipped')).status).toBe(404);
    expect((await setStatus(new Visitor(), id, 'shipped')).status).toBe(404);
    expect((await ownWants(member))[0].status).toBe('received');
    // 運営：決めた値だけ
    expect((await setStatus(operator, id, 'done')).status).toBe(400);
    expect((await setStatus(operator, id, '')).status).toBe(400);
    expect((await setStatus(operator, 'f'.repeat(32), 'read')).status).toBe(404);
    expect(WANT_STATUSES).toEqual(['received', 'read', 'designing', 'making', 'shipped']);
    for (const status of WANT_STATUSES) {
      const response = await setStatus(operator, id, status);
      expect(response.status, status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, status });
      expect((await ownWants(member))[0].status).toBe(status);
    }
    // ほかのサイトからの POST は 403
    expect((await operator.post(`/api/review/wants/${id}/status`, { status: 'read' }, 'https://evil.example')).status).toBe(403);

    const list = await (await operator.fetch('/api/review/wants')).text();
    expect(list).toContain(want);
    expect(list).not.toContain('user_id');
    expect(list).not.toContain(userId('member'));
    const csv = await (await operator.fetch('/api/review/wants.csv')).text();
    expect(csv).toContain(want);
    expect(csv).not.toContain(userId('member'));
    await clear(member);
  });

  test('退会すると、その人の頼んだ物は消える。ほかの人の物と、ログインしていない人の物は残る', async () => {
    const leaver = await visitorOf('leaver');
    const member = await visitorOf('member');
    await clear(member);
    const gone = mark('gone');
    const stays = mark('stays');
    const loose = mark('loose');
    expect((await send(leaver, { want: gone })).status).toBe(201);
    expect((await send(leaver, { want: `${gone} 2` })).status).toBe(201);
    expect((await send(member, { want: stays })).status).toBe(201);
    expect((await send(new Visitor(), { want: loose })).status).toBe(201);
    const theirs = d1<{ id: string }>(`SELECT id FROM wants WHERE user_id = ${quote(userId('leaver'))}`);
    expect(theirs).toHaveLength(2);
    // 運営の返事も、その行と一緒に消える
    const operator = await visitorOf('operator');
    const reply = mark('reply');
    expect((await operator.post(`/api/review/wants/${theirs[0].id}/reply`, { reply })).status).toBe(200);
    expect(d1(`SELECT id FROM wants WHERE reply = ${quote(reply)}`)).toHaveLength(1);

    expect((await leaver.post('/api/account/delete')).status).toBe(204);
    expect(d1(`SELECT id FROM wants WHERE reply = ${quote(reply)}`)).toEqual([]);
    expect(d1(`SELECT id FROM users WHERE id = ${quote(userId('leaver'))}`)).toEqual([]);
    expect(d1(`SELECT id FROM wants WHERE user_id = ${quote(userId('leaver'))}`)).toEqual([]);
    expect(d1(`SELECT id FROM wants WHERE want LIKE ${quote(`${gone}%`)}`)).toEqual([]);
    expect(d1(`SELECT user_id FROM wants WHERE want = ${quote(stays)}`)).toEqual([{ user_id: userId('member') }]);
    expect(d1(`SELECT user_id FROM wants WHERE want = ${quote(loose)}`)).toEqual([{ user_id: null }]);
    await clear(member);
  });

  test('運営の画面：進み具合を選ぶと、置かれる', async ({ page }) => {
    const member = await visitorOf('member');
    await clear(member);
    const want = mark('pick');
    expect((await send(member, { want })).status).toBe(201);
    await signInAs(page, PEOPLE.operator.login);
    await page.goto('/admin/wants');
    const row = page.locator('[data-want-row]', { hasText: want });
    await expect(row.locator('select[data-want-status]')).toHaveValue('received');
    await row.locator('select[data-want-status]').selectOption('designing');
    await expect.poll(async () => (await ownWants(member))[0].status).toBe('designing');
    await expect(row.locator('select[data-want-status]')).toHaveValue('designing');
    // 画面に、だれの物かは出ない
    await expect(row).not.toContainText(PEOPLE.member.handle);
    await clear(member);
  });

  test('口：本人には、書いた物の全部と、進み具合と、返事。ほかの人、ログインしていない人、形の違う番号は、読めない', async () => {
    const member = await visitorOf('member');
    const other = await visitorOf('pageLeaver');
    await clear(member);
    const want = mark('own');
    const id = await ask(member, { want, why: 'なぜ', now_doing: 'substitute', price_yen: 1200, x_handle: 'someone' });

    const mine = await detail(member, id);
    expect(mine.response.status).toBe(200);
    expect(mine.response.headers.get('Cache-Control')).toContain('no-store');
    expect(Object.keys(mine.want!).sort()).toEqual(['created_day', 'id', 'now_doing', 'price_yen', 'reply', 'reply_day', 'status', 'status_day', 'want', 'why', 'x_handle']);
    expect(mine.want).toMatchObject({ id, want, why: 'なぜ', now_doing: 'substitute', price_yen: 1200, x_handle: 'someone', created_day: today(), status: 'received', status_day: null, reply: null, reply_day: null });

    // ほかの人の物と、ない物は、同じ 404（あるかどうかも分からない）
    expect((await detail(other, id)).response.status).toBe(404);
    expect((await detail(member, 'f'.repeat(32))).response.status).toBe(404);
    expect((await detail(member, 'abc')).response.status).toBe(404);
    expect((await detail(new Visitor(), id)).response.status).toBe(401);
    await clear(member);
  });

  test('返事：書けるのは運営だけ。本人の1件の口にだけ出る。進み具合を変えた日が残る。運営の一覧に、だれの物かは出ない', async () => {
    const member = await visitorOf('member');
    const other = await visitorOf('pageLeaver');
    const operator = await visitorOf('operator');
    await clear(member);
    const want = mark('replied');
    const id = await ask(member, { want });
    const text = mark('reply');

    // 運営でない人には、ない口。ほかのサイトからの POST は 403
    expect((await reply(member, id, text)).status).toBe(404);
    expect((await reply(new Visitor(), id, text)).status).toBe(404);
    expect((await reply(operator, id, text, 'https://evil.example')).status).toBe(403);
    expect((await reply(operator, id, text, null)).status).toBe(403);
    expect((await detail(member, id)).want!.reply).toBeNull();
    // 形の違う物は受けない
    expect((await reply(operator, id, 'x'.repeat(1001))).status).toBe(400);
    expect((await reply(operator, id, 12)).status).toBe(400);
    expect((await reply(operator, id, 'a\u0000b')).status).toBe(400);
    expect((await reply(operator, 'f'.repeat(32), text)).status).toBe(404);

    expect((await reply(operator, id, `  ${text}  `)).status).toBe(200);
    expect((await detail(member, id)).want).toMatchObject({ reply: text, reply_day: today() });
    // 本人の一覧の口には、返事を出さない（1件のページでだけ読む）。ほかの人には、1件も読めない
    expect(JSON.stringify(await ownWants(member))).not.toContain(text);
    expect((await detail(other, id)).response.status).toBe(404);

    // 進み具合を変えると、その日が残る
    expect((await operator.post(`/api/review/wants/${id}/status`, { status: 'read' })).status).toBe(200);
    expect((await detail(member, id)).want).toMatchObject({ status: 'read', status_day: today() });

    // 運営の一覧：返事と、アカウントに結ばれているか（はい、いいえ）だけが増える。だれの物かは出ない
    const loose = mark('loose');
    expect((await send(new Visitor(), { want: loose })).status).toBe(201);
    const listed = ((await (await operator.fetch('/api/review/wants')).json()) as { wants: Record<string, unknown>[] }).wants;
    const linkedRow = listed.find((row) => row.id === id)!;
    const looseRow = listed.find((row) => row.want === loose)!;
    expect(linkedRow).toMatchObject({ reply: text, linked: 1 });
    expect(looseRow).toMatchObject({ reply: null, linked: 0 });
    expect(Object.keys(linkedRow)).not.toContain('user_id');
    expect(JSON.stringify(listed)).not.toContain('soon-user-');
    const csv = await (await operator.fetch('/api/review/wants.csv')).text();
    expect(csv).not.toContain('soon-user-');
    expect(csv).not.toContain(text);
    // アカウントに結ばれていない物には、返事を置けない（読める人がいないため）
    expect((await reply(operator, looseRow.id as string, text)).status).toBe(409);
    expect(d1(`SELECT reply FROM wants WHERE id = ${quote(looseRow.id as string)}`)).toEqual([{ reply: null }]);

    // 空にすると、返事は消える
    expect((await reply(operator, id, '   ')).status).toBe(200);
    expect((await detail(member, id)).want).toMatchObject({ reply: null, reply_day: null });
    // 取り消すと、返事ごと行が消える
    expect((await reply(operator, id, text)).status).toBe(200);
    expect((await cancel(member, id)).status).toBe(204);
    expect(d1(`SELECT id FROM wants WHERE id = ${quote(id)} OR reply = ${quote(text)}`)).toEqual([]);
    expect((await detail(member, id)).response.status).toBe(404);
    d1(`DELETE FROM wants WHERE want = ${quote(loose)}`);
  });

  test('運営の画面：アカウントに結ばれた物にだけ、返事の欄が出る。書いて置くと、本人の口に出る', async ({ page }) => {
    const member = await visitorOf('member');
    await clear(member);
    const want = mark('返事を待つ物');
    const loose = mark('結ばれていない物');
    const id = await ask(member, { want });
    expect((await send(new Visitor(), { want: loose })).status).toBe(201);

    await signInOperator(page);
    await page.goto('/admin/wants');
    const row = page.locator('[data-want-row]', { hasText: want });
    const answer = mark('画面からの返事');
    await row.getByRole('button', { name: copy.wants.reply.open }).click();
    await expect(row.getByLabel(copy.wants.reply.label)).toBeFocused();
    await page.keyboard.type(answer);
    await row.getByRole('button', { name: copy.wants.reply.save }).click();
    await expect(row.getByRole('status')).toHaveText(copy.wants.reply.saved);
    expect((await detail(member, id)).want!.reply).toBe(answer);
    const looseRow = page.locator('[data-want-row]', { hasText: loose });
    await expect(looseRow.locator('[data-want-unlinked]')).toBeVisible();
    await expect(looseRow.getByRole('button', { name: copy.wants.reply.open })).toHaveCount(0);
    // もう返事を書いた物は、開くと、その返事が見える
    await page.reload();
    await expect(row.getByLabel(copy.wants.reply.label)).toHaveValue(answer);
    await clear(member);
    d1(`DELETE FROM wants WHERE want = ${quote(loose)}`);
  });

  test('運営の一覧の画面：axe の serious と critical が 0', async ({ page }) => {
    const member = await visitorOf('member');
    await clear(member);
    await ask(member, { want: '画面の検査に使う物' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInOperator(page);
    await page.goto('/admin/wants', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: copy.wants.reply.open }).first().click();
    await expect(page.locator('[data-want-reply]').first()).toBeVisible();
    await checkScreen(page, '運営の欲しい物');
    await clear(member);
  });
});

// ---------------------------------------------------------------- 新しい登録
test.describe('新しい登録（live では開く）', () => {
  test('GitHub：はじめての人がログインすると、人ができて、/ は /home へ移る', async () => {
    const login = `live-new-${randomBytes(4).toString('hex')}`;
    const before = d1<{ n: number }>('SELECT COUNT(*) AS n FROM users')[0].n;
    const newcomer = new Visitor();
    const back = await loginAs(newcomer, login);
    expect(back.status).toBe(302);
    expect(back.headers.get('location')).not.toContain('signup_closed');
    expect(newcomer.cookies.has('ld_session')).toBe(true);
    const me = (await newcomer.me()) as { user: { handle: string } | null; operator?: boolean };
    expect(me.user).not.toBeNull();
    expect(d1<{ n: number }>('SELECT COUNT(*) AS n FROM users')[0].n).toBe(before + 1);
    expect((await newcomer.fetch('/')).headers.get('location')).toBe('/home');
    // 新しい人は運営ではない。運営の画面は 404 のまま
    expect((await newcomer.fetch('/admin')).status).toBe(404);
    expect((await newcomer.fetch('/api/review/wants')).status).toBe(404);
  });

  test('Google：名前を決める画面（/signup）が開き、登録できる', async () => {
    const login = `livegoogle${randomBytes(4).toString('hex')}`;
    const google = new Visitor();
    const back = await google.googleLogin(login);
    expect(back.status).toBe(302);
    expect(back.headers.get('location')).toBe('/signup');
    const page = await google.fetch('/signup');
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('<html data-site="inside" lang="ja">');
    expect((await google.fetch('/auth/signup/pending')).status).toBe(200);
    expect((await google.fetch(`/api/signup/handle-check?handle=${login}g`)).status).toBe(200);
    expect((await google.post('/auth/signup/complete', { handle: `${login}g` })).status).toBe(200);
    expect(((await google.me()) as { user: { handle: string } }).user.handle).toBe(`${login}g`);
  });

  test('画面：はじめての人が、右上の「ログイン」から Google で入り、名前を決めると、はじめの画面に着く', async ({ page }) => {
    const login = `livepage${randomBytes(4).toString('hex')}`;
    await page.context().addCookies([{ name: 'fake_google', value: login, url: FAKE_GOOGLE }]);
    await page.goto('/');
    await page.getByRole('link', { name: copy.room.login, exact: true }).click();
    await expect(page).toHaveURL('/login?next=%2F');
    await page.getByRole('link', { name: copy.login.google }).click();
    await expect(page).toHaveURL(/\/signup/);
    await expect(page.getByRole('heading', { level: 1, name: copy.signup.heading })).toBeVisible();
    const field = page.getByLabel(copy.signup.label);
    await expect(field).not.toHaveValue('');
    await field.fill(`${login}p`);
    await expect(page.getByText(copy.account.handle.ok)).toBeVisible();
    await checkScreen(page, '登録の画面');
    await page.getByRole('button', { name: copy.signup.submit }).click();
    await expect(page).toHaveURL('/home');
    await expect(page.locator('h1')).toHaveText(copy.room.home.title);
    // 決めた名前は、自分の紙に出る
    await page.getByRole('link', { name: copy.room.account, exact: true }).click();
    await expect(page.getByRole('dialog', { name: copy.account.heading })).toContainText(`@${login}p`);
    expect(d1(`SELECT handle FROM users WHERE handle = ${quote(`${login}p`)}`)).toHaveLength(1);
  });

  test('ログインの画面は、登録が止まっているとは言わない。今までの作品の道は閉じたまま', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('link', { name: copy.login.github })).toBeVisible();
    await expect(page.getByText(copy.login.signupClosed)).toHaveCount(0);
    await expect(page.getByText(copy.login.soonNote)).toHaveCount(0);
    const guest = new Visitor();
    expect((await guest.fetch('/new')).status).toBe(302);
    expect((await guest.fetch('/api/works')).status).toBe(503);
  });
});
