// 見つける：並べて見る（絵の一覧）と、探し方。1つずつ見る方は room.live.spec.ts、絵が本当に描けるかは stage.live.spec.ts。

import { expect, test, type Page } from '@playwright/test';
import { copy } from '../src/copy';
import { MADE } from '../src/made';
import { MADE_FACTS } from '../src/made.data';
import { sizeText } from '../src/room/size';
import { keepLocal } from './people';
import { bar, walk, withoutStage } from './room';
import { checkScreen, WIDTHS } from './screen';
import { mark } from './wants';

const text = copy.room;
const name = (slug: (typeof MADE)[number]['slug']) => text.made.items[slug].name;
const found = (page: Page) => page.locator('.room-found h2');
const tiles = (page: Page) => page.locator('.room-tile');
const spread = (page: Page) => page.getByRole('button', { name: text.find.spread });

test.beforeEach(async ({ page }) => {
  await keepLocal(page);
  await withoutStage(page);
  await page.goto('/made');
});

test('並べて見る：全部の物が、名前と大きさの付いた絵で並ぶ。探すと絞れて、部屋へ行って戻っても、並んだまま。もう一度押すと、1つずつに戻る', async ({ page }) => {
  await expect(spread(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(tiles(page)).toHaveCount(0);
  await spread(page).click();
  await expect(spread(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(tiles(page)).toHaveCount(MADE.length);
  for (const [index, { slug }] of MADE.entries()) {
    const tile = tiles(page).nth(index);
    await expect(tile).toHaveAttribute('href', `/made/${slug}`);
    await expect(tile).toContainText(name(slug));
    await expect(tile).toContainText(sizeText(MADE_FACTS[slug].outer));
  }
  await expect(page.locator('.room-found')).toBeHidden();
  // 同じ一覧を、2度読み上げさせない
  await expect(page.locator('main ul')).toHaveCount(1);

  // 送っても、1つ目の物の部屋へ入らない。キーボードをしまって、一覧を見せる
  await bar(page).fill('キーボード');
  await expect(tiles(page)).toHaveCount(2);
  await bar(page).press('Enter');
  await expect(bar(page)).not.toBeFocused();
  await expect(page).toHaveURL('/made');
  await tiles(page).last().click();
  await expect(page).toHaveURL('/made/keypad-knob');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name('keypad-knob'));
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/made');
  await expect(spread(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(tiles(page)).toHaveCount(MADE.length);

  // なければ、その言葉で作れる
  await bar(page).fill(mark('空飛ぶ茶わん'));
  await expect(tiles(page)).toHaveCount(0);
  await expect(found(page)).toHaveText(text.find.none);
  await expect(page.getByRole('button', { name: text.find.make })).toBeVisible();
  await page.getByRole('button', { name: text.find.clear }).click();
  await expect(tiles(page)).toHaveCount(MADE.length);

  await spread(page).click();
  await expect(tiles(page)).toHaveCount(0);
  await expect(found(page)).toHaveText(name(MADE[0].slug));
});

test('探し方：ひらがなとカタカナ、全角と半角を、同じ字と見る。変換の途中では、「ない」と言わない', async ({ page }) => {
  for (const words of ['らんぷ', 'ﾗﾝﾌﾟ', '　ランプ　']) {
    await bar(page).fill(words);
    await expect(found(page), words).toHaveText(name('lamp'));
    await bar(page).fill('');
    await expect(found(page), words).toHaveText(name(MADE[0].slug));
  }
  const keys = await page.context().newCDPSession(page);
  await bar(page).focus();
  for (const halfway of ['ｒ', 'ら', 'らｎ']) await keys.send('Input.imeSetComposition', { text: halfway, selectionStart: halfway.length, selectionEnd: halfway.length });
  await expect(bar(page)).toHaveValue('らｎ');
  await page.waitForTimeout(300);
  await expect(found(page)).not.toHaveText(text.find.none);
  await keys.send('Input.insertText', { text: 'ランプ' });
  await expect(bar(page)).toHaveValue('ランプ');
  await expect(found(page)).toHaveText(name('lamp'));
  // 決まった言葉が、途中の字のままでも、ないものは、ないと言う
  await bar(page).fill('');
  await keys.send('Input.imeSetComposition', { text: 'ぬぬぬ', selectionStart: 3, selectionEnd: 3 });
  await keys.send('Input.insertText', { text: 'ぬぬぬ' });
  await expect(found(page)).toHaveText(text.find.none);
});

for (const { width, height } of WIDTHS) {
  test(`幅${width}：並べた画面も、axe の serious と critical が 0、横へのはみ出しが 0。キーボードだけで、始めから終わりまでたどれる`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await spread(page).click();
    await expect(tiles(page)).toHaveCount(MADE.length);
    await checkScreen(page, `並べた画面 ${width}`);
    // Tab を、ページの頭から始める
    await page.evaluate(() => {
      const start = document.createElement('a');
      start.href = '#';
      document.body.prepend(start);
      start.focus();
      start.remove();
    });
    const stops = await walk(page, `並べた画面 ${width}`);
    for (const { slug } of MADE) expect(stops.some((stop) => stop.startsWith(`a:${name(slug)}`)), slug).toBe(true);
  });
}
