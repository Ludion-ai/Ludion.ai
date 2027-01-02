// 見本（運営だけ）：頼む、答え、値段、買う、作る、届く、話す、出す、の流れ。どこにも送らず、お金も動かず、この端末にだけ残る。
// 準備中のサーバーに、運営としてログインして見る。立体は読ませない（room.ts の withoutStage）。

import { expect, test, type Page } from '@playwright/test';
import { copy } from '../src/copy';
import { copyEn } from '../src/copy.en';
import { keepLocal, signInOperator } from './people';
import { act, bar, big, say, sub, withoutStage } from './room';
import { checkScreen, WIDTHS } from './screen';
import { mark } from './wants';

const text = copy.room;
/** テストの「まだ公開していない例」（scripts/test-examples.js） */
const box = { words: 'とにかく小さい、ためしの箱', name: 'ためしの箱', line: '6 × 4 × 3 cm。動きません。', price: 14_800, width: '横の幅', lack: '10 mm 足りません。', why: '中の物が、入りきりません。', maker: '見本さん', sure: 'ためしの、確かめたこと。', notYet: 'ためしの、まだのこと。', path: `/requests/${'7'.repeat(32)}` };
/** 見つけるの、いちばん前の物（同じテストの例。手で動かせる方） */
const button = { name: 'ためしのボタン' };
const EXAMPLES = '**/api/review/examples.js';
/** だれにでも見せる見本（src/sample/kinds.ts）。形のファイルも読む module なので、ここでは import できない */
const keypad = { name: '小型キーボード' };
const lamp = { name: '小型照明' };
const ROOM = /\/requests\/[0-9a-f]{32}$/;
const yen = (price: number) => `${price.toLocaleString('ja-JP')} 円`;

/** 読むだけでない要求（送る、変える、消す） */
const sent: string[] = [];

test.beforeEach(async ({ page }) => {
  sent.length = 0;
  page.on('request', (request) => {
    if (request.method() !== 'GET') sent.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  await keepLocal(page);
  await withoutStage(page);
  await signInOperator(page);
});

/** 見本の印。部屋では名前の下、一覧では題の横 */
const sampleMark = (page: Page) => page.locator(':is(.room-top, h1) .room-sample');
const person = (page: Page) => page.getByRole('link', { name: text.account, exact: true });
/** 見つけるの、真ん中の物の名前 */
const found = (page: Page) => page.locator('.room-found h2');
const you = (page: Page) => page.getByRole('dialog', { name: copy.account.heading });
/** 言ってから、答えが出るまで。考える、形にする、確かめる、の 7 秒 */
const answered = { timeout: 15_000 };
/** 買ってから、届くまで */
const arrived = { timeout: 25_000 };

test('はじめから終わりまで：言う、足りない所を決める、買う、届く、話しかける、出す、売れる、下げる。どこにも送らない', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/home');
  await say(page, box.words);
  await expect(page).toHaveURL(ROOM);
  const own = new URL(page.url()).pathname;
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(box.words);
  await expect(sampleMark(page)).toHaveText(text.sample);

  // 答え：成り立たない。いくつ足りないかを、数で言う
  await expect(big(page)).toHaveText(box.lack, answered);
  await expect(sub(page)).toHaveText(box.why);
  await page.getByRole('slider', { name: box.width }).press('End');
  await expect(big(page)).toHaveText('製作可能です。', answered);

  // 物理が許さない所へは、言葉でも行けない
  await say(page, '小型化');
  await expect(big(page)).toHaveText(box.lack, answered);
  await page.getByRole('slider', { name: box.width }).press('End');
  await expect(big(page)).toHaveText('製作可能です。', answered);

  // くわしく：確かめた事と、まだの事を、分けて言う
  await page.getByRole('button', { name: text.more }).click();
  const facts = page.getByRole('dialog', { name: text.more });
  await expect(facts).toContainText(box.sure);
  await expect(facts).toContainText(box.notYet);
  await page.keyboard.press('Escape');

  // 変えたいことを言う。値段は同じ。送るボタンを2度続けて押しても、例の言葉まで続けて言わない
  await bar(page).fill('黒に変更');
  await page.getByRole('button', { name: text.place.send }).dblclick();
  await expect(sub(page)).toHaveText('黒に変更しました。価格は変わりません。');
  await page.waitForTimeout(600);
  await expect(big(page)).toHaveText('製作可能です。');
  // した後は、欄の例が、反対の言葉になる。いつでも戻せる
  await expect(page.locator('.room-hint')).toHaveText('白に変更', answered);
  await say(page, '白に変更');
  await expect(sub(page)).toHaveText('白に変更しました。価格は変わりません。');
  await expect(page.locator('.room-hint')).toHaveText('黒に変更', answered);

  await act(page).getByRole('button', { name: `${yen(box.price)}で製作` }).click();
  const pay = page.getByRole('dialog', { name: '購入する' });
  await expect(pay).toContainText(yen(box.price));
  await expect(pay).toContainText('見本です。決済は行われません。');
  await pay.getByRole('button', { name: '購入する' }).click();
  await expect(big(page)).toHaveText('部品を調達しています。', answered);
  await expect(act(page)).toHaveCount(0);

  // 作っている間に読み直しても、続きから
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(box.words);
  await expect(big(page)).toHaveText('到着しました。', arrived);
  // ふたは、指で引き上げる。立体を見られない人には、ボタンがある
  await page.getByRole('button', { name: text.place.lid }).press('Enter');

  // 手元に来た物に、話しかける。部屋が夜になり、言い直すと朝に戻る
  const night = page.locator('html[data-night]');
  await say(page, '室内灯を消す');
  await expect(night).toBeAttached();
  await say(page, '室内灯を点ける');
  await expect(night).not.toBeAttached();
  // 話し言葉でも、通じる
  await say(page, '夜にして');
  await expect(night).toBeAttached();
  await say(page, '朝にして');
  await expect(night).not.toBeAttached();
  await say(page, '空を歩いて帰って');
  await expect(sub(page)).toHaveText('この見本では対応していません。');

  // 見つけるに出す。名前は、その場で直せる
  await say(page, '出品する');
  const post = page.getByRole('dialog', { name: '製品の出品' });
  await expect(post).toContainText('見本です。この端末の製品一覧にのみ表示されます。');
  await expect(post).toContainText('収益の配分は未定です。');
  const name = mark('うちの箱');
  await post.getByLabel('名称').fill(name);
  await post.getByRole('button', { name: '出品する' }).click();

  // 見つけるの真ん中に出て、いちばん前に並ぶ。自分の物なので、買うボタンは出ない
  await expect(page).toHaveURL('/made');
  await expect(found(page)).toHaveText(name);
  await page.getByRole('button', { name: text.find.next }).click();
  await expect(found(page)).toHaveText(button.name);
  await page.getByRole('button', { name: text.find.last }).click();
  await expect(found(page)).toHaveText(name);
  await page.getByRole('button', { name: text.find.see, exact: true }).click();
  await expect(big(page)).toHaveText(name);
  await expect(page).not.toHaveURL(own);
  await expect(act(page)).toHaveCount(0);

  // 下げると、並びから消える
  await page.getByRole('button', { name: text.more }).click();
  await expect(facts).toContainText('販売数');
  await facts.getByRole('button', { name: '出品を取り下げる' }).click();
  await expect(page).toHaveURL('/made');
  await expect(found(page)).toHaveText(button.name);
  await expect(facts).toBeHidden();
  await bar(page).fill(name);
  await expect(found(page)).toHaveText(text.find.none);

  // 手元の物は、そのまま残る
  await page.goto('/requests');
  await expect(page.locator('.room-tile').first()).toHaveText(new RegExp(`${box.name}納品済み`));
  expect(sent).toEqual([]);
});

test('だれかが買うと、ほかの画面にいても知らせが来る。押すと、その物の部屋へ。アカウントの「販売実績」にも数が出る', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/requests');
  await page.locator('.room-tile', { hasText: keypad.name }).click();
  await page.getByRole('button', { name: text.more }).click();
  await page.getByRole('dialog', { name: text.more }).getByRole('button', { name: '出品する' }).click();
  await page.getByRole('dialog', { name: '製品の出品' }).getByRole('button', { name: '出品する' }).click();
  await expect(page).toHaveURL('/made');
  await page.getByRole('link', { name: text.nav.make }).click();
  const note = page.locator('.room-news');
  await expect(note).toHaveText(`見本利用者が「${keypad.name}」を購入しました`, { timeout: 20_000 });
  await note.click();
  await expect(sub(page)).toHaveText('販売数：1 個');
  await page.goto('/account');
  await expect(you(page).getByRole('link', { name: /^販売実績/ })).toContainText('1 個');
  await you(page).getByRole('link', { name: /^販売実績/ }).click();
  await expect(you(page)).toContainText('収益の配分未定');
  expect(sent).toEqual([]);
});

test('見つける：名前にない言いかえでも、払える額でも見つかる。並べて見る時は、値段が付く', async ({ page }) => {
  await page.goto('/made');
  await expect(found(page)).toHaveText(box.name);
  for (const words of ['照明', 'らいと']) {
    await bar(page).fill(words);
    await expect(found(page), words).toHaveText(lamp.name);
  }
  await bar(page).fill(`${box.price - 1}円まで`);
  await expect(found(page)).not.toHaveText(box.name);
  await bar(page).fill(`${box.price}円の${box.name}`);
  await expect(found(page)).toHaveText(box.name);
  await bar(page).fill('1円');
  await expect(found(page)).toHaveText(text.find.none);
  await bar(page).fill('');
  await page.getByRole('button', { name: text.find.spread }).click();
  await expect(page.locator('.room-tile', { hasText: box.name })).toContainText(yen(box.price));
  expect(sent).toEqual([]);
});

test('ほかの人の物を、そのまま買える。見せている物は残り、同じ物が1つ、自分の物になる', async ({ page }) => {
  await page.goto('/made');
  await expect(found(page)).toHaveText(box.name);
  await expect(page.locator('.room-found')).toContainText(box.maker);
  await expect(sampleMark(page)).toHaveText(text.sample);
  await page.getByRole('button', { name: text.find.see, exact: true }).click();
  await expect(page).toHaveURL(box.path);
  await expect(sub(page)).toHaveText(box.line);
  await act(page).getByRole('button', { name: `${yen(box.price)}で購入` }).click();
  await page.getByRole('dialog', { name: '購入する' }).getByRole('button', { name: '購入する' }).click();
  await expect(big(page)).toHaveText('部品を調達しています。', answered);
  await expect(page).toHaveURL(ROOM);
  await expect(page).not.toHaveURL(box.path);
  await page.goto('/requests');
  await expect(page.locator('.room-tile').first()).toContainText(box.name);
  await page.goto('/made');
  await expect(found(page)).toHaveText(box.name);
  expect(sent).toEqual([]);
});

test('まだ公開していない例：はじめの画面の、いちばん前に浮かぶ。置いていない時も、読めない時も、公開している例だけで動き、続きは消えない', async ({ page }) => {
  const hint = page.locator('.room-hint');
  await page.goto('/home');
  await expect(hint).toHaveText(box.words);
  // 何も書かずに送ると、見せている例を、そのまま言う
  await page.getByRole('button', { name: text.home.go }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(box.words);
  const own = new URL(page.url()).pathname;
  await page.goto('/en/home');
  await expect(hint).toHaveText('The smallest test box possible');

  for (const answer of [{ body: 'export default null;' }, { body: 'export default () => { throw new Error("古い道具"); };' }, { status: 500, body: '' }]) {
    await page.route(EXAMPLES, (route) => route.fulfill({ contentType: 'text/javascript', ...answer }));
    await page.goto('/home');
    await expect(hint).toHaveText(text.home.ideas[0]);
    await page.goto('/requests');
    const tiles = page.locator('.room-tile');
    await expect(tiles.first()).toContainText(keypad.name);
    await expect(tiles).toHaveCount(2);
    await page.goto(own);
    await expect(page.getByText(text.place.missing.title)).toBeVisible();
    await page.goto('/made');
    await expect(found(page)).toHaveText(keypad.name);
    await page.unroute(EXAMPLES);
  }

  await page.goto(own);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(box.words);
});

test('この端末に残っている見本は、前の言い方で残っていても、今の言い方で見せる。自分で書いた言葉は、そのまま', async ({ page }) => {
  const part = { phase: 'here', born: Date.now(), held: false, value: 0, tone: 1, pace: 1 };
  const own = { path: `/requests/${'a'.repeat(32)}`, words: 'いつもの小さな明かり' };
  const canned = { path: `/requests/${'b'.repeat(32)}`, words: '左手だけで使う、4 つのキー' };
  const post = { path: `/requests/${'c'.repeat(32)}`, kind: 'lamp', name: '小さな明かり', line: '3.4 × 2.4 cm。USB-C でつなぎます。', tone: 1, sold: 2 };
  const saved = { things: [{ ...part, ...canned, kind: 'keypad' }, { ...part, ...own, kind: 'lamp' }], posts: [post] };
  await page.addInitScript((store) => localStorage.setItem('ld-samples', store), JSON.stringify(saved));
  const title = page.getByRole('heading', { level: 1 });
  await page.goto(canned.path);
  await expect(title).toHaveText(text.home.ideas[0]);
  await page.goto(own.path);
  await expect(title).toHaveText(own.words);
  // 出した物は、いちばん前に並ぶ
  await page.goto('/made');
  await page.getByRole('button', { name: text.find.last }).click();
  await expect(found(page)).toHaveText(lamp.name);
  await expect(page.locator('.room-found')).toContainText('3.4 × 2.4 cm、USB-C 接続');
});

test('答えられない頼みは、答えられないと言う。そのまま頼むと、見本でない、本当の下書きになる', async ({ page }) => {
  const words = mark('海の底まで歩く靴');
  await page.goto('/home');
  await say(page, words);
  await expect(big(page)).toHaveText('現時点では判定できません。', answered);
  await expect(sampleMark(page)).toHaveText(text.sample);
  await act(page).getByRole('button', { name: 'この内容で依頼' }).click();
  await expect(big(page)).toHaveText(text.wants.draft.title);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(words);
  await expect(sampleMark(page)).toHaveCount(0);
  await expect(act(page).getByRole('button', { name: text.wants.draft.send })).toBeVisible();
  expect(sent).toEqual([]);
});

test('見本は、運営の紙で切れる。切ると、本物だけになる。入れ直すと、続きから。英語では、出さない', async ({ page }) => {
  await page.goto('/requests');
  const tiles = page.locator('.room-tile');
  await expect(tiles).toHaveCount(2);
  await expect(tiles.nth(0)).toContainText(keypad.name);
  await expect(tiles.nth(1)).toContainText(lamp.name);
  await expect(sampleMark(page)).toHaveText(text.sample);

  await person(page).click();
  const toggle = you(page).getByRole('switch', { name: text.you.samples });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(you(page).getByText(text.you.coming)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/requests');
  await expect(page.getByText(text.mine.empty)).toBeVisible();
  await expect(page.locator('.room-sample')).toHaveCount(0);

  // 読み直しても、切れたまま。見つけるには、設計した物だけ
  await page.goto('/made');
  await expect(found(page)).toHaveText(text.made.items['keypad-knob'].name);
  await expect(page.locator('.room-sample')).toHaveCount(0);

  await person(page).click();
  await you(page).getByRole('switch', { name: text.you.samples }).click();
  await page.keyboard.press('Escape');
  await expect(found(page)).toHaveText(button.name);
  await expect(sampleMark(page)).toHaveText(text.sample);

  await page.goto('/en/requests');
  await expect(page.getByText(copyEn.room.mine.empty)).toBeVisible();
  await expect(page.locator('.room-sample')).toHaveCount(0);
  await page.goto('/en/account');
  await expect(page.getByRole('dialog', { name: copyEn.account.heading }).getByText(copyEn.room.you.coming)).toHaveCount(0);
});

test('これからのアカウント：プラン、配送先、支払方法、販売実績。見本と書いてあり、何も入れられない', async ({ page }) => {
  await page.goto('/home');
  await person(page).click();
  const sheet = you(page);
  for (const [name, words] of [
    ['プラン', '価格未定'],
    ['配送先', '現在は見本のため、住所は入力できません。'],
    ['支払方法', '現在は見本のため、カード情報は入力できません。'],
    ['販売実績', '販売実績はありません。'],
  ] as const) {
    await sheet.getByRole('link', { name: new RegExp(`^${name}`) }).click();
    await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(name);
    await expect(sheet).toContainText(words);
    await expect(sheet.locator('.room-sample')).toHaveText(text.sample);
    await expect(sheet.locator('input, textarea, select')).toHaveCount(0);
    await sheet.getByRole('button', { name: text.back }).click();
    await expect(sheet.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible();
  }
  expect(sent).toEqual([]);
});

for (const { width, height } of WIDTHS) {
  test(`見本の画面の検査：幅${width} で、axe の serious と critical が 0、横へのはみ出しが 0`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height });
    for (const path of ['/home', '/requests', '/made', box.path, '/account', '/account#plan', '/account#address', '/account#card', '/account#sales']) {
      // 紙の中身だけが替わる道（#）も、読み直して見る
      await page.goto('about:blank');
      await page.goto(path, { waitUntil: 'networkidle' });
      await checkScreen(page, `${path} ${width}`);
    }
    await page.goto('/home');
    await say(page, box.words);
    await expect(big(page)).toHaveText(box.lack, answered);
    await checkScreen(page, `足りない答え ${width}`);
    await page.getByRole('slider', { name: box.width }).press('End');
    await expect(big(page)).toHaveText('製作可能です。', answered);
    await checkScreen(page, `作れる答え ${width}`);
    await act(page).getByRole('button').click();
    await expect(page.getByRole('dialog', { name: '購入する' })).toBeVisible();
    await checkScreen(page, `買う紙 ${width}`);
    await page.keyboard.press('Escape');
    await page.goto('/requests');
    await page.locator('.room-tile', { hasText: keypad.name }).click();
    await expect(bar(page)).toBeVisible();
    await checkScreen(page, `手元にある物 ${width}`);
    await say(page, '出品する');
    await expect(page.getByRole('dialog', { name: '製品の出品' })).toBeVisible();
    await checkScreen(page, `出す紙 ${width}`);
  });
}
