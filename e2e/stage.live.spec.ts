// 立体（three.js）の側。形のファイルの中身、字の後に読むこと、本当に描けること、触ると開いて部品の名前が出ること、人に見せる絵。
// 絵を描くので遅い。言葉の側の確かめは room.live.spec.ts。

import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PEOPLE } from '../scripts/people.mjs';
import { copy } from '../src/copy';
import { MADE_SLUGS, type MadeSlug } from '../src/made';
import { MADE_FACTS } from '../src/made.data';
import { keepLocal, signInAs } from './people';
import { bar, big, problemsOf, shapeFile, sub } from './room';
import { runAxe } from './screen';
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

/** 画面の一部の写真。絵の部品がない機械では、描き始めの間、ブラウザが写真を断ることがあるので、撮れるまで待つ */
async function photo(page: Page, clip: { x: number; y: number; width: number; height: number }): Promise<Buffer> {
  let picture: Buffer = Buffer.alloc(0);
  await expect(async () => {
    picture = await page.screenshot({ clip });
  }).toPass({ timeout: SLOW });
  return picture;
}
/** その四角（CSS の選び方か、画面の所）の中で、地の白（limit より明るい所）でない点の割合。描かれたかを見る */
async function inked(page: Page, where: string | Parameters<typeof photo>[1], limit = 225): Promise<number> {
  const clip = typeof where === 'string' ? await page.locator(where).first().boundingBox() : where;
  if (!clip) return 0;
  const picture = (await photo(page, clip)).toString('base64');
  return page.evaluate(async ([data, most]) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const pen = canvas.getContext('2d')!;
    pen.drawImage(image, 0, 0);
    const dots = pen.getImageData(0, 0, image.width, image.height).data;
    let count = 0;
    for (let at = 0; at < dots.length; at += 4) if (Math.min(dots[at], dots[at + 1], dots[at + 2]) < most) count += 1;
    return count / (dots.length / 4);
  }, [picture, limit] as const);
}
/** その点のまわりの、明るさ（0〜255） */
async function bright(page: Page, { x, y }: { x: number; y: number }): Promise<number> {
  const picture = (await photo(page, { x: x - 10, y: y - 10, width: 20, height: 20 })).toString('base64');
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = document.createElement('canvas');
    const pen = canvas.getContext('2d')!;
    pen.drawImage(image, 0, 0);
    const dots = pen.getImageData(0, 0, image.width, image.height).data;
    return dots.reduce((sum, value, at) => (at % 4 === 3 ? sum : sum + value), 0) / ((dots.length / 4) * 3);
  }, picture);
}
/** 人に見せる絵の、大きさ、角の色、物の所と字の所の、地でない点の割合 */
const posterOf = (picture: Locator) =>
  picture.evaluate(async (node: HTMLImageElement) => {
    await node.decode();
    const canvas = document.createElement('canvas');
    canvas.width = node.naturalWidth;
    canvas.height = node.naturalHeight;
    const pen = canvas.getContext('2d', { willReadFrequently: true })!;
    pen.drawImage(node, 0, 0);
    const [red, green, blue] = pen.getImageData(4, 4, 1, 1).data;
    const marked = (top: number, height: number) => {
      const dots = pen.getImageData(0, top, canvas.width, height).data;
      let count = 0;
      for (let at = 0; at < dots.length; at += 4) if (Math.abs(dots[at] - red) + Math.abs(dots[at + 1] - green) + Math.abs(dots[at + 2] - blue) > 120) count += 1;
      return count / (dots.length / 4);
    };
    return { width: canvas.width, height: canvas.height, corner: [red, green, blue], thing: marked(200, 1000), words: marked(1440, 240), note: marked(1860, 80) };
  });
const drawn = (page: Page, label: string, selector = '.room-spot') => expect.poll(() => inked(page, selector), { message: `${label} が描かれる`, timeout: SLOW }).toBeGreaterThan(0.02);

/** この検査のブラウザは AR を開けないので、開けると答えさせる */
const opensAr = (page: Page) =>
  page.addInitScript(() => {
    const { supports } = DOMTokenList.prototype;
    DOMTokenList.prototype.supports = function (token: string) {
      return token === 'ar' || supports.call(this, token);
    };
  });

/** AR のファイル（縮めていない zip の中の字）から、形の端（m）と、長さの単位を読む */
const sizeInFile = (link: Locator) =>
  link.evaluate(async (node: HTMLAnchorElement) => {
    const words = await (await fetch(node.href.split('#')[0])).text();
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (const [, points] of words.matchAll(/point3f\[\] points = \[([^\]]*)\]/g))
      for (const [, ...at] of points.matchAll(/\(([^,]+), ([^,]+), ([^)]+)\)/g))
        at.map(Number).forEach((value, axis) => {
          low[axis] = Math.min(low[axis], value);
          high[axis] = Math.max(high[axis], value);
        });
    return { low, high, unit: /metersPerUnit = (\S+)/.exec(words)?.[1] };
  });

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
    const closed = await photo(page, spot);
    await page.mouse.click(OPEN.x, OPEN.y);
    await expect.poll(async () => (await photo(page, spot)).equals(closed), { timeout: SLOW }).toBe(false);
    // 開ききってから、いちばん大きい部品（USB-C の口）に触る
    await expect(async () => {
      await page.mouse.click(PORT.x, PORT.y);
      await expect(sub(page)).toHaveText(text.parts['usbc-power'], { timeout: 800 });
    }).toPass({ timeout: SLOW });
    expect(problems).toEqual([]);
  });

  test('部屋の明かりを消すと、台の上の物も暗くなる。見えなくはならない。つけると戻る', async ({ page }) => {
    const turn = (lamp: string) => page.evaluate((next) => {
      localStorage.setItem('ld-lamp', next);
      window.dispatchEvent(new StorageEvent('storage'));
    }, lamp);
    await page.goto('/made/lamp');
    await drawn(page, 'lamp');
    await page.waitForTimeout(1500);
    const day = await bright(page, OPEN);
    expect(day).toBeGreaterThan(200);
    await turn('off');
    await expect.poll(() => bright(page, OPEN), { timeout: SLOW }).toBeLessThan(day - 40);
    await page.waitForTimeout(1500);
    expect(await bright(page, OPEN)).toBeGreaterThan(70);
    await turn('on');
    await expect.poll(() => bright(page, OPEN), { timeout: SLOW }).toBeGreaterThan(day - 4);
  });

  test('部屋に置いて見る（iPhone と iPad の AR）：実物の大きさの時にだけ出る。開けない端末では出ない', async ({ page }) => {
    const button = page.getByRole('button', { name: text.place.life.label });
    const link = page.getByRole('link', { name: text.place.atHome });
    await page.goto('/made/lamp');
    await drawn(page, 'lamp');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(1500);
    await expect(link).toHaveCount(0);

    await opensAr(page);
    const problems = problemsOf(page);
    await page.reload();
    await drawn(page, 'lamp');
    await expect(link).toHaveCount(0);
    await button.click();
    await expect(link).toBeVisible({ timeout: SLOW });
    expect(await runAxe(page)).toEqual([]);
    await button.click();
    await expect(link).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('部屋に置いて見る：ファイルの中も、実物の大きさ。床に立っていて、大きさは変えられない', async ({ page }) => {
    await opensAr(page);
    for (const slug of MADE_SLUGS) {
      await page.goto(`/made/${slug}`);
      await page.getByRole('button', { name: text.place.life.label }).click();
      const link = page.getByRole('link', { name: text.place.atHome });
      await expect(link).toBeVisible({ timeout: SLOW });
      // Safari が AR で開くのは、rel が ar で、中身が img だけのリンク
      await expect(link).toHaveAttribute('rel', 'ar');
      await expect(link).toHaveAttribute('href', /^blob:.+#allowsContentScaling=0$/);
      expect(await link.evaluate((node) => [...node.children].map(({ tagName }) => tagName))).toEqual(['IMG']);
      const { low, high, unit } = await sizeInFile(link);
      const [width, depth, height] = MADE_FACTS[slug].outer;
      expect(unit, slug).toBe('1');
      for (const [axis, size] of [width, height, depth].entries()) expect((high[axis] - low[axis]) * 1000, `${slug} ${'xyz'[axis]}`).toBeCloseTo(size, 1);
      expect(Math.abs(low[1]), slug).toBeLessThan(0.0001);
    }
  });

  test('人に見せる：今の姿と明かりのまま、物と名前を1枚の絵にする。実物の写真でないと書く。マウスの端末では、保存する', async ({ page }) => {
    const { name } = text.made.items.lamp;
    const problems = problemsOf(page);
    const sheet = page.getByRole('dialog', { name: text.show.title });
    const open = async () => {
      await page.goto('/made/lamp');
      // 夜は地も黒いので、物の所の明るさで待つ
      await expect.poll(() => bright(page, OPEN), { timeout: SLOW }).toBeGreaterThan(70);
      await page.getByRole('button', { name: text.more }).click();
      await page.getByRole('button', { name: text.show.title }).click();
      const picture = sheet.getByRole('img', { name: text.show.picture(name) });
      await expect(picture).toBeVisible({ timeout: SLOW });
      return posterOf(picture);
    };
    const day = await open();
    expect(day).toMatchObject({ width: 1600, height: 2000, corner: [255, 255, 255] });
    // 物、名前、注意の字が、みな描かれている
    for (const part of ['thing', 'words', 'note'] as const) expect(day[part], part).toBeGreaterThan(0.01);
    expect(await runAxe(page)).toEqual([]);
    const saved = page.waitForEvent('download');
    await sheet.getByRole('button', { name: text.show.save }).click();
    expect((await saved).suggestedFilename()).toBe(`${name}.png`);
    await expect(sheet).toBeHidden();

    await page.addInitScript(() => localStorage.setItem('ld-lamp', 'off'));
    const night = await open();
    expect(night.corner).toEqual([0, 0, 0]);
    for (const part of ['thing', 'words', 'note'] as const) expect(night[part], part).toBeGreaterThan(0.01);
    expect(problems).toEqual([]);
  });

  test('立体を読み終わる前に くわしく を開いても、読み終われば 人に見せる が出て、物の写った絵になる', async ({ page }) => {
    const { name } = text.made.items.lamp;
    const problems = problemsOf(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/assets\/theatre-[^/]+\.js$/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/made/lamp');
    await page.getByRole('button', { name: text.more }).click();
    const facts = page.getByRole('dialog', { name: text.more });
    await expect(facts).toBeVisible();
    const show = facts.getByRole('button', { name: text.show.title });
    await expect(show).toHaveCount(0);
    release();
    await expect(show).toBeVisible({ timeout: SLOW });
    await show.click();
    const picture = page.getByRole('dialog', { name: text.show.title }).getByRole('img', { name: text.show.picture(name) });
    await expect(picture).toBeVisible({ timeout: SLOW });
    expect((await posterOf(picture)).thing).toBeGreaterThan(0.01);
    expect(problems).toEqual([]);
  });

  test('並べて見る時は、絵が1つずつ描かれる。マウスを動かすと、台の上の物を、少し横から覗ける（動きを減らす設定では、動かない）', async ({ page }) => {
    const problems = problemsOf(page);
    await page.goto('/made');
    await drawn(page, '見つけるの真ん中の物');
    await page.getByRole('button', { name: text.find.spread }).click();
    for (const index of MADE_SLUGS.keys()) await drawn(page, `${index} 番目の絵`, `.room-tiles li:nth-child(${index + 1}) canvas`);

    const peek = async (x: number) => {
      await page.mouse.move(x, 420);
      await page.waitForTimeout(1500);
      return photo(page, (await page.locator('.room-spot').boundingBox())!);
    };
    await page.goto('/made/lamp');
    await drawn(page, 'lamp');
    const left = await peek(4);
    expect((await peek(386)).equals(left)).toBe(false);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await drawn(page, 'lamp');
    const still = await peek(4);
    expect((await peek(386)).equals(still)).toBe(true);
    expect(problems).toEqual([]);
  });

  test('置く場所の広さを言うと、その広さの箱が立つ。入る物がなければ、空の箱だけが残る', async ({ page }) => {
    const problems = problemsOf(page);
    await page.goto('/made');
    await drawn(page, '見つけるの真ん中の物');
    await bar(page).fill('2cm');
    await expect(page.locator('.room-found h2')).toHaveText(text.find.none);
    // 細い線だけなので、点は少ない
    await expect.poll(() => inked(page, '.room-spot'), { timeout: SLOW }).toBeLessThan(0.015);
    await page.waitForTimeout(1500);
    const small = await inked(page, '.room-spot');
    expect(small).toBeGreaterThan(0.001);
    await bar(page).fill('2.5cm');
    await expect.poll(() => inked(page, '.room-spot'), { timeout: SLOW }).toBeGreaterThan(small * 1.1);
    // 広い場所の箱は、全部が入るように引いて見せる
    await bar(page).fill('5cm');
    await drawn(page, '箱の中の物');
    expect(problems).toEqual([]);
  });

  test('低い画面でも、箱の線は、探す欄にも、名前の字にも重ならない', async ({ page }) => {
    const problems = problemsOf(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const [width, height] of [
      [360, 640],
      [1280, 640],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto('/made');
      await drawn(page, '見つけるの真ん中の物');
      for (const words of ['10cm', '20×15cm']) {
        await bar(page).fill(words);
        await expect(page.locator('.room-found h2')).not.toHaveText(text.find.none);
        await drawn(page, `${words} の箱の中の物`);
        const top = (await bar(page).locator('..').boundingBox())!;
        const name = (await page.locator('.room-found h2').boundingBox())!;
        // 影はうすいので、線の濃さだけを数える。字の上の空きは 8px で見る
        for (const y of [top.y + top.height + 2, name.y - 8]) expect(await inked(page, { x: width * 0.2, y, width: width * 0.6, height: 6 }, 200), `${width}x${height} ${words} ${y}`).toBe(0);
      }
    }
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

test.describe('指の端末', () => {
  test.describe.configure({ timeout: 150_000 });
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('人に見せる：端末の共有で送る。やめた時は、紙を開いたまま。送ったら、しまう', async ({ page }) => {
    await page.addInitScript(() => {
      const state = { refuse: true, given: [] as string[] };
      Object.assign(window, { ldShare: state });
      navigator.canShare = (data) => data?.files?.length === 1;
      navigator.share = async (data) => {
        if (state.refuse) throw new DOMException('やめた', 'AbortError');
        state.given.push(...(data?.files ?? []).map((file) => `${file.name} ${file.type}`));
      };
    });
    await page.goto('/made/lamp');
    await drawn(page, 'lamp');
    await page.getByRole('button', { name: text.more }).click();
    await page.getByRole('button', { name: text.show.title }).click();
    const sheet = page.getByRole('dialog', { name: text.show.title });
    const send = sheet.getByRole('button', { name: text.show.send });
    await expect(send).toBeEnabled({ timeout: SLOW });
    await send.click();
    await page.waitForTimeout(500);
    await expect(sheet).toBeVisible();
    await page.evaluate(() => ((window as unknown as { ldShare: { refuse: boolean } }).ldShare.refuse = false));
    await send.click();
    await expect(sheet).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as { ldShare: { given: string[] } }).ldShare.given)).toEqual([`${text.made.items.lamp.name}.png image/png`]);
  });
});
