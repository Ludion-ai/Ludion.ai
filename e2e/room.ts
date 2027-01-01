// 中の画面（1つの物に、1つの部屋）の確かめで、共通に使う道具。

import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

/**
 * 立体（three.js）を読ませない。立体を出せない端末と同じで、言葉の側だけで進む。
 * 絵を描く力のない CI でも、待たずに確かめられる。立体そのものは stage.live.spec.ts が見る。
 */
export const withoutStage = (page: Page) => page.route('**/assets/theatre-*.js', (route) => route.abort());

/** 立体を読ませなかった時に、画面が残す知らせ（誤りではない） */
export const isStageNotice = (text: string) => text.includes('立体を出せない') || text.includes('net::ERR_FAILED');

/**
 * 機械とブラウザの違いで出る知らせ（画面の誤りではない）。
 * 描く力の弱い機械（絵の部品がない CI など）と、Permissions-Policy で断っている機能を、はじめから知らないブラウザ（Linux の bluetooth）。
 */
const MACHINE = /GPU stall|GL Driver Message|software WebGL|GroupMarker|KHR_parallel_shader_compile|Permissions-Policy header: Unrecognized feature/i;

/** 誤りと警告を集める。known は、その確かめで出てよい知らせ */
export function problemsOf(page: Page, known: (text: string) => boolean = () => false): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    const text = message.text();
    if (['error', 'warning'].includes(message.type()) && !MACHINE.test(text) && !known(text)) problems.push(text);
  });
  return problems;
}

/** 部屋の、大きい文と小さい文 */
export const big = (page: Page) => page.locator('.room-big');
export const sub = (page: Page) => page.locator('.room-sub');
/** 部屋の下の、手を動かす所 */
export const act = (page: Page) => page.locator('.room-act');
/** 言葉の欄（作る、見つける、部屋で、同じ1つ） */
export const bar = (page: Page) => page.locator('.room-say input');

/** 欄に書いて送る */
export async function say(page: Page, words: string) {
  await bar(page).fill(words);
  await bar(page).press('Enter');
}

/** 形のファイル（src の .shape）の中身 */
export const shapeFile = (path: string): Buffer => gunzipSync(readFileSync(fileURLToPath(new URL(`../src/${path}`, import.meta.url))));

/** 言葉の欄の、書いている間の印（ふちの 1px の線。にじんで出る） */
const RING = '0px 0px 0px 1px';

/**
 * Tab だけで、画面を始めから終わりまでたどる。
 * 止まった所に focus の印（2px 以上の outline。言葉の欄は、ふちの線）が見え、画面の中にある。最後に、押せる物の全部に止まったかを見る。
 */
export async function walk(page: Page, label: string): Promise<string[]> {
  const stops: string[] = [];
  for (let step = 0; step < 120; step += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const node = document.activeElement as HTMLElement | null;
      if (!node || node === document.body || node.dataset.walked) return null;
      node.dataset.walked = '1';
      const name = (node.getAttribute('aria-label') ?? node.textContent ?? '').trim().slice(0, 30);
      const key = `${node.tagName.toLowerCase()}:${name}`;
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      return {
        key,
        sign: node.closest('.room-say') && node.tagName === 'INPUT' ? 'ring' : 'outline',
        outline: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2,
        clear: box.top >= -1 && box.left >= -1 && box.bottom <= window.innerHeight + 1 && box.right <= window.innerWidth + 1,
      };
    });
    if (!stop) break;
    if (stop.sign === 'ring') await expect.poll(() => page.locator('.room-say').evaluate((node) => getComputedStyle(node).boxShadow), `${label} focus の印：${stop.key}`).toContain(RING);
    else expect(stop.outline, `${label} focus の印：${stop.key}`).toBe(true);
    expect(stop.clear, `${label} 画面の中にある：${stop.key}`).toBe(true);
    stops.push(stop.key);
  }
  const missed = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(':is(a[href], button, input, textarea, select, [tabindex])')]
      .filter((node) => node.tabIndex >= 0 && !node.matches(':disabled') && !node.closest('[inert]') && (document.querySelector('dialog[open]')?.contains(node) ?? true))
      .filter((node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden' && !node.dataset.walked)
      .map((node) => node.outerHTML.slice(0, 120)),
  );
  expect(missed, `${label} Tab で止まらない物`).toEqual([]);
  return stops;
}
