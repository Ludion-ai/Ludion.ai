// 手で動かせる物：置き場から形と中身を読んで、電気が通る。押すと中のプログラムが答えて、明かりがつき、部屋が暗くなる。
// 中身は、押している間だけ光る、テストの物（scripts/test-inside.mjs）。立体を描くので遅い。電気の決まりの方は power.rules.spec.ts。

import { expect, test } from '@playwright/test';
import { copy } from '../src/copy';
import { keepLocal, signInOperator } from './people';
import { big, problemsOf, say } from './room';

const text = copy.room;
/** 形と中身を読んで、電気が通るまで（遅い機械でも） */
const SLOW = 30_000;

test('押すと、中のプログラムが答えて光る。ふたを開けている間は押せない。ほかの画面へ移ると、電気が切れる', async ({ page }) => {
  test.setTimeout(120_000);
  const problems = problemsOf(page);
  await keepLocal(page);
  await signInOperator(page);
  await page.goto(`/requests/${'6'.repeat(32)}`);
  await expect(big(page)).toHaveText('ためしのボタン');
  const press = page.getByRole('button', { name: text.place.alive.pressPart(1) });
  await expect(press).toBeAttached({ timeout: SLOW });
  expect(page.workers()).toHaveLength(1);

  const dark = page.locator('html[data-night]');
  await expect(dark).toHaveCount(0);
  await press.press('Enter');
  await expect(dark).toHaveCount(1, { timeout: SLOW });
  await expect(dark).toHaveCount(0, { timeout: SLOW });

  // 同じ言葉で、開いて、閉じる
  await say(page, '内部を表示');
  await expect(press).toHaveCount(0, { timeout: SLOW });
  await say(page, '内部を表示');
  await expect(press).toBeAttached({ timeout: SLOW });

  await page.getByRole('button', { name: text.back, exact: true }).click();
  await expect(page).toHaveURL('/made');
  await expect.poll(() => page.workers().length).toBe(0);
  expect(problems).toEqual([]);
});
