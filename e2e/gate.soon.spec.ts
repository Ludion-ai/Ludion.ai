// 準備中は、運営でない人を中の画面へ入れない（頼んだ物、作られた物も / へ移す）。
// 準備中のページには、ログインした人の帯も、ページの間の動きの指定も入れない。

import { expect, test } from '@playwright/test';
import { PEOPLE } from '../scripts/people.mjs';
import { keepLocal, loginAs, signInAs } from './people';
import { Visitor } from './visitor';

const ID = 'a'.repeat(32);
const NEW_PATHS = ['/requests', `/requests/${ID}`, '/made', '/made/lamp', '/made/keypad-4'];

test.beforeEach(async ({ page }) => {
  await keepLocal(page);
});

test('運営でない人（ログインしていない人、会員）：新しい道は / へ移す（英語は /en へ）。中身は返さない', async () => {
  const member = new Visitor();
  expect((await loginAs(member, PEOPLE.member.login)).status).toBe(302);
  for (const visitor of [new Visitor(), member]) {
    for (const path of NEW_PATHS) {
      const response = await visitor.fetch(path);
      expect(response.status, path).toBe(302);
      expect(response.headers.get('location'), path).toBe('/');
      const english = await visitor.fetch(`/en${path}`);
      expect(english.status, `/en${path}`).toBe(302);
      expect(english.headers.get('location'), `/en${path}`).toBe('/en');
    }
    // 運営の返事の口と、まだ公開していない例は、運営でない人には、ないのと同じ
    expect((await visitor.post(`/api/review/wants/${ID}/reply`, { reply: 'x' })).status).toBe(404);
    for (const path of ['/api/review/examples.js', '/api/review/things/test-key.shape', '/api/review/things/test-key.inside']) {
      const hidden = await visitor.fetch(path);
      expect(hidden.status, path).toBe(404);
      expect(await hidden.json(), path).toEqual({ error: 'not_found' });
    }
  }
});

test('準備中のページには、帯も、帯を出す台本も、ページの間の動きの指定も、明かりの台本も、ホーム画面の姿も入らない（端末に印が残っていても）', async ({ page }) => {
  const response = await new Visitor().fetch('/');
  const body = await response.text();
  expect(body).toContain('<html data-site="soon" lang="ja">');
  expect(body).not.toContain('view-transition');
  expect(body).not.toContain('ld-lamp');
  expect(body).not.toContain('/site/');
  expect(body).not.toContain('ld-signed');
  expect(body).not.toContain('data-signed');

  // 端末に「ログインした人」の印が残っていても、会員にも、ログインしていない人にも、帯は出ない
  await page.addInitScript(() => localStorage.setItem('ld-signed', '1'));
  for (const signedIn of [false, true]) {
    if (signedIn) await signInAs(page, PEOPLE.member.login);
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('data-site', 'soon');
    await expect(page.locator('[data-dock]')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-signed');
  }
});

test('運営は中へ入れる：新しい道が開く。共有のキャッシュに置かない', async () => {
  const operator = new Visitor();
  expect((await loginAs(operator, PEOPLE.operator.login)).status).toBe(302);
  for (const path of [...NEW_PATHS, '/en/made', '/en/requests']) {
    const response = await operator.fetch(path);
    expect(response.status, path).toBe(200);
    expect(await response.text(), path).toContain('data-site="inside"');
    expect(response.headers.get('Cache-Control'), path).toBe('private, no-store');
  }
  expect((await operator.fetch('/made/no-such-thing')).status).toBe(404);
  // まだ公開していない例（テストの物）。運営の端末にも、共有のキャッシュにも残さない
  const examples = await operator.fetch('/api/review/examples.js');
  expect(examples.status).toBe(200);
  expect(examples.headers.get('Content-Type')).toBe('text/javascript; charset=utf-8');
  expect(examples.headers.get('Cache-Control')).toBe('private, no-store');
  expect(await examples.text()).toContain('TestBox');
  const shape = await operator.fetch('/api/review/things/test-key.shape');
  expect(shape.status).toBe(200);
  expect(shape.headers.get('Cache-Control')).toBe('private, no-store');
  expect((await shape.arrayBuffer()).byteLength).toBeGreaterThan(100_000);
  expect((await operator.fetch('/api/review/things/no-such-thing.shape')).status).toBe(404);
});
