// 立体（three.js）の側。形のファイルの中身、字の後に読むこと、本当に描けること、触ると開いて部品の名前が出ること。
// 絵を描くので遅い。言葉の側の確かめは room.live.spec.ts。

import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PEOPLE } from '../scripts/people.mjs';
import { copy } from '../src/copy';
import { MADE_SLUGS, type MadeSlug } from '../src/made';
import { MADE_FACTS } from '../src/made.data';
import { keepLocal, signInAs } from './people';
import { big, shapeFile, sub } from './room';
import { Visitor } from './visitor';
import { ask, clear, visitorOf } from './wants';

const text = copy.room;
/** 形を読んで、描き終わるまで（遅い機械でも） */
const SLOW = 30_000;
/** 390×844 の画面で、閉じたランプの真ん中と、開いたランプの USB-C の口 */
const OPEN = { x: 195, y: 310 };
const PORT = { x: 130, y: 278 };

const partsOf = (slug: MadeSlug) => JSON.parse(readFileSync(fileURLToPath(new URL(`../src/room/shapes/${slug}.parts.json`, import.meta.url)), 'utf8')) as [string, string, string][];

/** glb の頭の JSON（形の名前と、材料の名前） */
function headOf(bytes: Buffer): { text: string; names: string[] } {
  expect(bytes.toString('latin1', 0, 4)).toBe('glTF');
  const json = bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12));
  return { text: json, names: (JSON.parse(json) as { nodes: { name: string }[] }).nodes.map((node) => node.name) };
}

/** その四角の中で、白い地でない点の割合。描かれたかを見る */
async function inked(page: Page, selector: string): Promise<number> {
  const clip = await page.locator(selector).first().boundingBox();
  if (!clip) return 0;
  const picture = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const pen = canvas.getContext('2d')!;
    pen.drawImage(image, 0, 0);
    const dots = pen.getImageData(0, 0, image.width, image.height).data;
    let count = 0;
    for (let at = 0; at < dots.length; at += 4) if (Math.min(dots[at], dots[at + 1], dots[at + 2]) < 225) count += 1;
    return count / (dots.length / 4);
  }, picture);
}
const drawn = (page: Page, label: string, selector = '.room-spot') => expect.poll(() => inked(page, selector), { message: `${label} が描かれる`, timeout: SLOW }).toBeGreaterThan(0.02);

/** 誤りと警告を集める。描く力の弱い機械（絵の部品がない CI など）が出す知らせは数えない */
function problemsOf(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type()) && !/GPU stall|GL Driver Message|software WebGL|GroupMarker|KHR_parallel_shader_compile/i.test(message.text())) problems.push(message.text());
  });
  return problems;
}

test.beforeEach(async ({ page }) => {
  await keepLocal(page);
});

test.describe('形のファイル', () => {
  for (const slug of MADE_SLUGS) {
    test(`${slug}：箱、ふた、基板と、一覧の部品が、名前で入っている。値段、型番、メーカー、作る所の名前はない`, () => {
      const parts = partsOf(slug);
      expect(parts).toHaveLength(MADE_FACTS[slug].parts);
      expect(new Set(parts.map(([ref]) => ref)).size).toBe(parts.length);
      for (const [ref, kind, value] of parts) {
        expect(ref).toMatch(/^[A-Z]+\d+$/);
        // 部品の名前は、日本語と英語の両方にある
        expect(Object.keys(text.parts)).toContain(kind);
        expect(value).toMatch(/^$|^[\d.]+ (Ω|kΩ|MΩ|pF|nF|µF|V)$/);
      }
      const { text: head, names } = headOf(shapeFile(`room/shapes/${slug}.shape`));
      for (const name of ['base', 'lid', 'board']) expect(names).toContain(name);
      const isPart = (name: string) => parts.some(([ref]) => name === `part:${ref}` || name.startsWith(`part:${ref} `));
      for (const [ref] of parts) expect(names.some((name) => name === `part:${ref}` || name.startsWith(`part:${ref} `)), ref).toBe(true);
      expect(names.filter((name) => name.startsWith('part:')).every(isPart)).toBe(true);
      // 道具の中の覚え書き（extras）は外してある
      expect(head).not.toContain('"extras"');
      for (const body of [JSON.stringify(parts), head]) expect(body).not.toMatch(/mpn|manufacturer|price|yen|quote|JLC|supplier|lcsc|[A-Z]:\\|\/home\/|\/Users\//i);
    });
  }
});

test.describe('描く', () => {
  // 絵の部品がない機械では、1こまに 0.2 秒かかる。小さい画面で描いて、長めに待つ
  test.describe.configure({ timeout: 150_000 });
  test.use({ viewport: { width: 390, height: 844 } });

  test('立体の仕組みは、字と欄が出た後に読む（HTML の頭では呼ばない）。見本は、運営でない人には読ませない', async ({ page }) => {
    const html = await (await new Visitor().fetch('/')).text();
    expect(html).toContain(text.home.title);
    for (const name of ['theatre-', 'materials-', 'model-', 'sample-', 'tools-', '.shape', '/api/']) expect(html, name).not.toContain(name);

    const problems = problemsOf(page);
    const files: string[] = [];
    page.on('request', (request) => files.push(new URL(request.url()).pathname));
    await page.goto('/');
    await drawn(page, 'はじめの画面の例');
    await page.getByRole('link', { name: text.nav.find }).click();
    await drawn(page, '見つけるの真ん中の物');
    expect(files.some((file) => file.includes('/theatre-'))).toBe(true);
    expect(files.filter((file) => /\/(sample|You)-/.test(file))).toEqual([]);
    expect(problems).toEqual([]);
  });

  test('設計した物：どれも形が描ける', async ({ page }) => {
    const problems = problemsOf(page);
    for (const slug of MADE_SLUGS) {
      await page.goto(`/made/${slug}`);
      await expect(big(page)).toHaveText(text.made.items[slug].name);
      await drawn(page, slug);
    }
    expect(problems).toEqual([]);
  });

  test('設計した物：触ると開いて、中の部品に触ると、名前を言う', async ({ page }) => {
    const problems = problemsOf(page);
    await page.goto('/made/lamp');
    await drawn(page, 'lamp');
    const spot = (await page.locator('.room-spot').boundingBox())!;
    const closed = await page.screenshot({ clip: spot });
    await page.mouse.click(OPEN.x, OPEN.y);
    await expect.poll(async () => (await page.screenshot({ clip: spot })).equals(closed), { timeout: SLOW }).toBe(false);
    // 開ききってから、いちばん大きい部品（USB-C の口）に触る
    await expect(async () => {
      await page.mouse.click(PORT.x, PORT.y);
      await expect(sub(page)).toHaveText(text.parts['usbc-power'], { timeout: 800 });
    }).toPass({ timeout: SLOW });
    expect(problems).toEqual([]);
  });

  test('わたしの物の絵も描ける。まだ形のない物は、しずくで見せる', async ({ page }) => {
    const member = await visitorOf('member');
    await clear(member);
    await ask(member, { want: 'まだ形のない物' });
    const problems = problemsOf(page);
    await signInAs(page, PEOPLE.member.login);
    await page.goto('/requests');
    await expect.poll(() => inked(page, '.room-tile canvas'), { timeout: SLOW }).toBeGreaterThan(0);
    await page.locator('.room-tile').click();
    await expect(big(page)).toHaveText(text.wants.says.received);
    expect(problems).toEqual([]);
    await clear(member);
  });
});
