// 部屋の明かり（自分の紙の「この端末」）：つける、端末に合わせる、消す。どの画面にも効き、この端末にだけ残る。
// 台の上の物がどう暗くなるかは stage.live.spec.ts。物の部屋で「電気を消して」と言った時は samples.soon.spec.ts。

import { expect, test, type Page } from '@playwright/test';
import { PEOPLE } from '../scripts/people.mjs';
import { copy } from '../src/copy';
import { keepLocal, signInAs } from './people';
import { withoutStage } from './room';
import { checkScreen } from './screen';
import { ask, clear, uniqueIp, visitorOf } from './wants';

const text = copy.room;
const { lamp } = text.you;
const KEY = 'ld-lamp';
const BLACK = 'rgb(0, 0, 0)';
const WHITE = 'rgb(255, 255, 255)';

const night = (page: Page) => page.locator('html[data-night]');
const edge = (page: Page) => page.locator('meta[name="theme-color"]');
const ground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const choice = (page: Page, name: string) => page.getByRole('radiogroup', { name: lamp.label }).getByRole('radio', { name });

async function isNight(page: Page, label: string) {
  await expect(night(page), label).toBeAttached();
  await expect(edge(page), label).toHaveAttribute('content', '#000000');
  await expect.poll(() => ground(page), label).toBe(BLACK);
}
async function isDay(page: Page, label: string) {
  await expect(night(page), label).toHaveCount(0);
  await expect(edge(page), label).toHaveAttribute('content', '#ffffff');
  await expect.poll(() => ground(page), label).toBe(WHITE);
}

test.beforeEach(async ({ page }) => {
  await keepLocal(page);
  await withoutStage(page);
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': uniqueIp() });
});

test('はじめは明るい（端末がダークモードでも）。消すと、紙も部屋も、ふつうのページも暗くなり、読み直しても残る。つけると戻る', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await signInAs(page, PEOPLE.member.login);
  await page.goto('/account');
  await expect(choice(page, lamp.on)).toBeChecked();
  await isDay(page, 'はじめ');

  await choice(page, lamp.off).check();
  await isNight(page, '消した');
  for (const path of ['/home', '/made', '/account/delete', '/terms']) {
    await page.goto(path);
    await isNight(page, path);
  }

  await page.goto('/account');
  await expect(choice(page, lamp.off)).toBeChecked();
  // 矢印のキーでも選べる
  await choice(page, lamp.off).press('ArrowRight');
  await expect(choice(page, lamp.on)).toBeChecked();
  await isDay(page, 'つけた');
  // はじめの選びに戻ったら、何も残さない
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull();
});

test('端末に合わせる：端末のダークモードといっしょに、その場で変わる', async ({ page }) => {
  await signInAs(page, PEOPLE.member.login);
  await page.goto('/account');
  await choice(page, lamp.auto).check();
  await isDay(page, '端末は明るい');
  await page.emulateMedia({ colorScheme: 'dark' });
  await isNight(page, '端末が暗くなった');
  await page.reload();
  await isNight(page, '読み直した');
  await page.emulateMedia({ colorScheme: 'light' });
  await isDay(page, '端末が明るくなった');
});

test('消している人には、はじめの1枚から暗い（JS が届く前に、白く光らない）', async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, 'off'), KEY);
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.goto('/');
  await expect(night(page)).toBeAttached();
  // ブラウザの枠の色も
  await expect(edge(page)).toHaveAttribute('content', '#000000');
  expect(await ground(page)).toBe(BLACK);
});

test('消した時も、どの画面も読める：axe の serious と critical が 0', async ({ page }) => {
  test.setTimeout(300_000);
  const member = await visitorOf('member');
  await clear(member);
  const id = await ask(member, { want: '夜に見る物', why: '暗い所でも読めるか見るため', price_yen: 5000 });
  await page.addInitScript((key) => localStorage.setItem(key, 'off'), KEY);
  await page.setViewportSize({ width: 390, height: 844 });
  const look = async (path: string) => {
    await page.goto(path, { waitUntil: 'networkidle' });
    await expect(night(page), path).toBeAttached();
    await checkScreen(page, `夜の ${path}`);
  };
  for (const path of ['/', '/made', '/made/lamp', '/login', '/privacy']) await look(path);
  await signInAs(page, PEOPLE.member.login);
  for (const path of ['/home', '/requests', '/account/delete']) await look(path);
  // 紙：自分の紙と、その中身、くわしく、Ludion について
  for (const path of ['/account', '/account#profile', '/account#login', '/account#sessions']) await look(path);
  await look(`/requests/${id}`);
  await page.getByRole('button', { name: text.more }).click();
  await checkScreen(page, '夜の、くわしくの紙');
  await look('/home');
  await page.getByRole('button', { name: text.about }).click();
  await expect(page.getByRole('dialog', { name: text.about })).toBeVisible();
  await checkScreen(page, '夜の、印の紙');
  await clear(member);
  // 運営の画面
  await signInAs(page, PEOPLE.operator.login);
  for (const path of ['/admin', '/admin/wants', '/admin/products']) await look(path);
});
