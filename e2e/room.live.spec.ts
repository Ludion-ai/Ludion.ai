// 中の画面（全員に出す形）：1つの物に、1つの部屋。
// 道と HTML、言ってから送るまで、わたしの物、頼んだ物の部屋、見つける、見せている物、画面の検査。
// 立体（three.js）は読ませない（room.ts の withoutStage）。立体は stage.live.spec.ts。口と持ち主の決まりは wants.live.spec.ts。

import { expect, test, type Page } from '@playwright/test';
import { PEOPLE } from '../scripts/people.mjs';
import { copy } from '../src/copy';
import { copyEn } from '../src/copy.en';
import { MADE } from '../src/made';
import { MADE_FACTS } from '../src/made.data';
import { RulerControl } from '../src/room/ruler';
import { sizeText } from '../src/room/size';
import { keepLocal, signInAs } from './people';
import { act, bar, big, isStageNotice, say, sub, walk, withoutStage } from './room';
import { checkScreen, readCls, watchCls, WIDTHS } from './screen';
import { Visitor } from './visitor';
import { ask, clear, d1, mark, ownWants, quote, reply, send, uniqueIp, visitorOf } from './wants';

const text = copy.room;
const english = copyEn.room;
const ROOM = /\/requests\/[0-9a-f]{32}$/;
/** 自分の物ではない、ない番号 */
const NOBODY = 'f'.repeat(32);

test.beforeEach(async ({ page }) => {
  await keepLocal(page);
  await withoutStage(page);
  // 送る回数の制限に、ほかのテストと一緒に数えられないように
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': uniqueIp() });
});

/** 棚の商品を1つ置いて、終わったら下ろす */
const SHELF = { id: 'room-shelf', name: '確かめの棚', tagline: '画面を確かめるための物です。', body: 'この商品は、画面を確かめるために置いています。', price_yen: 12000, name_en: 'A test shelf', tagline_en: 'Only here for a test.' };
async function shelve(run: () => Promise<void>) {
  const operator = await visitorOf('operator');
  expect((await operator.post('/api/review/products', { ...SHELF, status: 'listed' })).status).toBe(200);
  try {
    await run();
  } finally {
    expect((await operator.post('/api/review/products', { ...SHELF, status: 'draft' })).status).toBe(200);
  }
}

// ---------------------------------------------------------------- 道と HTML
test.describe('道と HTML', () => {
  test('ログインしていない人：作る、見つける、見せている物は開く。自分の画面はログインへ送る。前の形の道は、今の画面へ。共有のキャッシュに置かない', async () => {
    const guest = new Visitor();
    for (const [path, lang, words] of [
      ['/', 'ja', text.home.title],
      ['/en', 'en', english.home.title],
      ['/made', 'ja', text.find.title],
      ['/made/lamp', 'ja', text.made.items.lamp.name],
      ['/en/made/lamp', 'en', english.made.items.lamp.name],
    ] as const) {
      const response = await guest.fetch(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get('Cache-Control'), path).toBe('private, no-store');
      const body = await response.text();
      expect(body, path).toContain(`<html data-site="inside" lang="${lang}">`);
      // JS が動く前から、読める言葉が入っている
      expect(body, path).toContain(words);
    }
    const id = 'a'.repeat(32);
    for (const [path, to] of [
      ['/home', '/login?next=%2Fhome'],
      ['/en/home', '/en/login?next=%2Fen%2Fhome'],
      ['/requests', '/login?next=%2Frequests'],
      ['/en/requests', '/en/login?next=%2Fen%2Frequests'],
      [`/requests/${id}`, `/login?next=${encodeURIComponent(`/requests/${id}`)}`],
      ['/account', '/login?next=%2Faccount'],
      ['/welcome', '/'],
      ['/en/welcome', '/en'],
      ['/make', '/'],
      ['/en/make', '/en'],
      ['/products', '/made'],
      ['/en/products', '/en/made'],
      // 形の違う番号と名前は、ほかの「ない道」と同じに、/ へ移す
      ['/requests/abc', '/'],
      ['/made/Lamp', '/'],
    ] as const) {
      const response = await guest.fetch(path);
      expect(response.status, path).toBe(302);
      expect(response.headers.get('location'), path).toBe(to);
      expect(response.headers.get('Cache-Control'), path).toBe('private, no-store');
    }
    for (const path of ['/made/no-such-thing', '/en/made/nope', '/products/none']) expect((await guest.fetch(path)).status, path).toBe(404);
  });

  test('ログインした人：/ は /home へ移る。HTML は人で変わらず、端末でも変わらない。頼んだ物の中身は、HTML にも題にも入らない', async () => {
    const member = await visitorOf('member');
    const other = await visitorOf('pageLeaver');
    await clear(member);
    const want = mark('secret-want');
    const id = await ask(member, { want, why: mark('secret-why') });
    for (const [path, to] of [
      ['/', '/home'],
      ['/en', '/en/home'],
    ] as const) {
      const response = await member.fetch(path);
      expect(response.status, path).toBe(302);
      expect(response.headers.get('location'), path).toBe(to);
      expect(response.headers.get('Cache-Control'), path).toBe('private, no-store');
    }
    for (const [path, title] of [
      ['/home', text.home.pageTitle],
      ['/requests', text.mine.pageTitle],
      [`/requests/${id}`, text.place.pageTitle],
      ['/made', text.find.pageTitle],
      ['/account', copy.account.pageTitle],
    ] as const) {
      const response = await member.fetch(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get('Cache-Control'), path).toBe('private, no-store');
      const body = await response.text();
      expect(body, path).toContain(`<title>${title}</title>`);
      expect(body, path).not.toContain('secret-');
      expect(body, path).not.toContain(PEOPLE.member.handle);
      expect(await (await other.fetch(path)).text(), `${path} は人で変わらない`).toBe(body);
      const phone = await member.fetch(path, { headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' } });
      expect(await phone.text(), `${path} は端末で変わらない`).toBe(body);
    }
    // 本人だけの画面に、共有の絵は付けない
    expect(await (await member.fetch(`/requests/${id}`)).text()).not.toContain('og:image');
    await clear(member);
  });

  test('見つけると、設計した物：共有のための題、説明、絵が HTML に入る。絵は、設計の絵', async () => {
    const guest = new Visitor();
    for (const [path, title, description] of [
      ['/made', text.find.pageTitle, text.find.description],
      ['/en/made', english.find.pageTitle, english.find.description],
      ...MADE.map(({ slug }) => [`/made/${slug}`, text.made.itemTitle(text.made.items[slug].name), text.made.items[slug].about] as const),
      ['/en/made/light-3', english.made.itemTitle(english.made.items['light-3'].name), english.made.items['light-3'].about],
    ] as const) {
      const body = await (await guest.fetch(path)).text();
      expect(body, path).toContain(`<title>${title}</title>`);
      expect(body, path).toContain(`<meta property="og:title" content="${title}"`);
      expect(body, path).toContain(`<meta name="description" content="${description}"`);
      const image = /<meta property="og:image" content="([^"]+)"/.exec(body)?.[1];
      expect(image, path).toMatch(/\/site\/[a-z0-9-]+-1200\.webp$/);
      const picture = await guest.fetch(new URL(image!).pathname);
      expect(picture.status, image).toBe(200);
      expect(picture.headers.get('Content-Type'), image).toBe('image/webp');
      expect((await picture.arrayBuffer()).byteLength, image).toBeGreaterThan(1000);
    }
  });
});

// ---------------------------------------------------------------- 言ってから、送るまで
test.describe('言ってから、送るまで', () => {
  test('ログインしていない人：言うと、物の部屋へ。値段を決めて、ログインして送る。言葉は POST /api/want にだけ送り、道にも題にも入らない', async ({ page }) => {
    const member = await visitorOf('member');
    await clear(member);
    const said = mark('窓ぎわの小さな明かり');
    const key = said.split('-')[1];
    const carried: string[] = [];
    page.on('request', (request) => {
      if (decodeURIComponent(request.url()).includes(key) || (request.postData() ?? '').includes(key)) carried.push(`${request.method()} ${new URL(request.url()).pathname}`);
    });

    await page.goto('/');
    await expect(page.locator('h1')).toHaveText(text.home.title);
    await say(page, said);
    await expect(page).toHaveURL(ROOM);
    await expect(page).toHaveTitle(text.place.pageTitle);
    // 言った言葉が、そのまま部屋の名前になる
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(said);
    await expect(big(page)).toHaveText(text.wants.draft.title);
    await expect(sub(page)).toHaveText(text.wants.draft.sub);
    await expect(act(page)).toContainText(text.wants.draft.note);

    // 値段：はじめは「決めない」。キーでも動かせる
    const price = page.getByRole('slider', { name: text.wants.draft.label });
    await expect(price).toHaveAttribute('aria-valuetext', text.wants.draft.undecided);
    await price.press('PageUp');
    await expect(price).toHaveAttribute('aria-valuetext', text.yen(5000));
    await price.press('ArrowRight');
    await expect(price).toHaveAttribute('aria-valuetext', text.yen(6000));
    await price.press('End');
    await expect(price).toHaveAttribute('aria-valuetext', text.yen(100_000));
    await price.press('Home');
    await expect(price).toHaveAttribute('aria-valuetext', text.wants.draft.undecided);
    await price.press('PageUp');
    await expect(price).toHaveAttribute('aria-valuetext', text.yen(5000));
    expect(carried).toEqual([]);

    // ログインの画面へ。戻り先は、この部屋
    const room = new URL(page.url()).pathname;
    await page.getByRole('button', { name: text.wants.draft.login }).click();
    await expect(page).toHaveURL(`/login?next=${encodeURIComponent(room)}`);
    await signInAs(page, PEOPLE.member.login);
    await page.goto(room);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(said);
    await expect(page.getByRole('slider', { name: text.wants.draft.label })).toHaveAttribute('aria-valuetext', text.yen(5000));

    // 送る。本当の番号の道に替わり、部屋はそのまま
    await page.getByRole('button', { name: text.wants.draft.send }).click();
    await expect(big(page)).toHaveText(text.wants.says.received);
    await expect(sub(page)).toHaveText(text.wants.notStarted);
    await expect(act(page)).toHaveCount(0);
    const [row] = await ownWants(member);
    await expect(page).toHaveURL(`/requests/${row.id}`);
    expect(d1(`SELECT user_id, want, why, price_yen, lang, status FROM wants WHERE id = ${quote(row.id)}`)).toEqual([{ user_id: `soon-user-${PEOPLE.member.handle}`, want: said, why: null, price_yen: 5000, lang: 'ja', status: 'received' }]);
    expect(carried).toEqual(['POST /api/want']);
    // 送ったら、下書きは残らない。読み直しても、同じ部屋
    expect(await page.evaluate(() => sessionStorage.getItem('ld-want-carry'))).toBeNull();
    await page.reload();
    await expect(big(page)).toHaveText(text.wants.says.received);
    await clear(member);
  });

  test('つまみ：さわるまでのゆれは、値を変えない。決まったら、1度だけ知らせる。動いている途中で送っても、行き先の値になる', () => {
    const ruler = new RulerControl();
    const values = new Set<number>();
    let swayed = 0;
    let rests = 0;
    ruler.onChange = (value, seen) => {
      values.add(value);
      if (seen !== value) swayed += 1;
    };
    ruler.onRest = () => (rests += 1);
    ruler.start({ from: 0, to: 100_000, step: 1000, pitch: 10, label: '', show: String }, 5000);
    const wait = (seconds: number) => {
      for (let frame = 0; frame < seconds * 60; frame += 1) ruler.tick(1 / 60, false);
    };
    wait(20);
    expect([...values]).toEqual([5000]);
    expect(swayed).toBeGreaterThan(0);
    expect(rests).toBe(0);
    ruler.nudge(1);
    wait(0.05);
    expect(ruler.value).toBeLessThan(5900);
    ruler.finish();
    expect(ruler.value).toBe(6000);
    expect(rests).toBe(1);
    ruler.nudge(5);
    wait(3);
    expect(Math.round(ruler.value)).toBe(11_000);
    expect(rests).toBe(2);
  });

  test('遅い回線：画面が動き出す前に書いた言葉も、なくさない。動き出すまでは、送らない', async ({ page }) => {
    for (const path of ['/', '/made']) {
      let release = () => {};
      const held = new Promise<void>((done) => (release = done));
      await page.route('**/assets/index-*.js', async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(path, { waitUntil: 'commit' });
      await bar(page).fill('ランプ');
      // 例の字は、書いた言葉に重ならない
      await expect(page.locator('.room-hint')).toBeHidden();
      await bar(page).press('Enter');
      await expect(bar(page)).toHaveValue('ランプ');
      release();
      if (path === '/') {
        await page.getByRole('button', { name: text.home.go }).click();
        await expect(page).toHaveURL(ROOM);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('ランプ');
      } else {
        await expect(page.locator('.room-found h2')).toHaveText(text.made.items.lamp.name);
        await expect(page).toHaveURL('/made');
      }
      await page.unroute('**/assets/index-*.js');
    }
  });

  test('何も書かずに送ると、見せている例を、そのまま言う。英語では、英語で聞いて、言語は en で置く', async ({ page }) => {
    const member = await visitorOf('member');
    await clear(member);
    await signInAs(page, PEOPLE.member.login);
    await page.goto('/en/home');
    await expect(page.locator('h1')).toHaveText(english.home.title);
    await expect(page.locator('.room-hint')).toHaveText(english.home.ideas[0]);
    await page.getByRole('button', { name: english.home.go }).click();
    await expect(page).toHaveURL(/\/en\/requests\/[0-9a-f]{32}$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(english.home.ideas[0]);
    // 値段を決めなければ、値段は置かない
    await page.getByRole('button', { name: english.wants.draft.send }).click();
    await expect(big(page)).toHaveText(english.wants.says.received);
    expect(d1(`SELECT want, price_yen, lang FROM wants WHERE user_id = ${quote(`soon-user-${PEOPLE.member.handle}`)}`)).toEqual([{ want: english.home.ideas[0], price_yen: null, lang: 'en' }]);
    await clear(member);
  });

  test('送れなかった時は、そう言う。下書きは残り、もう一度送れる。やめると、消える', async ({ page }) => {
    const member = await visitorOf('member');
    await clear(member);
    const said = mark('送れない物');
    await signInAs(page, PEOPLE.member.login);
    await page.goto('/home');
    await say(page, said);
    const button = page.getByRole('button', { name: text.wants.draft.send });
    for (const [status, words] of [
      [500, copy.soon.want.errors.failed],
      [429, copy.soon.want.errors.limited],
    ] as const) {
      await page.route('**/api/want', (route) => route.fulfill({ status, json: {} }));
      await button.click();
      await expect(sub(page)).toHaveText(words);
      await expect(button).toBeEnabled();
      await page.unroute('**/api/want');
    }
    expect(await ownWants(member)).toEqual([]);

    // はじめの画面に「つづき」が1つ出る。わたしの物では「まだ送っていません」
    await page.goto('/home');
    await expect(page.locator('.room-more')).toContainText(said);
    await page.goto('/requests');
    await expect(page.locator('.room-tile')).toHaveText(new RegExp(`${said}${text.wants.states.draft}`));
    await page.locator('.room-tile').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(said);
    await page.getByRole('button', { name: text.more }).click();
    await page.getByRole('dialog', { name: text.more }).getByRole('button', { name: text.wants.discard }).click();
    await expect(page).toHaveURL('/requests');
    await expect(page.getByText(text.mine.empty)).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('ld-want-carry'))).toBeNull();
  });
});

// ---------------------------------------------------------------- わたしの物
test.describe('わたしの物', () => {
  test('まだない時、読めない時、ある時。新しい順に、今の様子を言う。押すと、その物の部屋へ', async ({ page }) => {
    const member = await visitorOf('member');
    const operator = await visitorOf('operator');
    await clear(member);
    await signInAs(page, PEOPLE.member.login);
    await page.goto('/requests');
    await expect(page.locator('h1')).toHaveText(text.mine.title);
    await expect(page.getByText(text.mine.empty)).toBeVisible();
    await page.getByRole('button', { name: text.mine.start }).click();
    await expect(page).toHaveURL('/home');

    const first = mark('先に頼んだ物');
    const second = mark('後に頼んだ物');
    const id = await ask(member, { want: first });
    await ask(member, { want: second });
    d1(`UPDATE wants SET created_day = '2026-12-01' WHERE id = ${quote(id)}`);
    expect((await operator.post(`/api/review/wants/${id}/status`, { status: 'designing' })).status).toBe(200);

    await page.route('**/api/account/wants', (route) => route.fulfill({ status: 500, json: {} }));
    await page.goto('/requests');
    await expect(page.getByRole('alert')).toContainText(text.mine.failed);
    // 読めなかっただけなのに、「何もありません」とは言わない
    await expect(page.getByText(text.mine.empty)).toHaveCount(0);
    await page.unroute('**/api/account/wants');
    await page.getByRole('button', { name: text.mine.again }).click();
    const tiles = page.locator('.room-tile');
    await expect(tiles).toHaveText([new RegExp(`${second}${text.wants.states.received}`), new RegExp(`${first}${text.wants.states.designing}`)]);
    await expect(page.getByRole('alert')).toHaveCount(0);

    await tiles.nth(1).click();
    await expect(page).toHaveURL(`/requests/${id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(first);
    await expect(big(page)).toHaveText(text.wants.says.designing);
    await page.getByRole('button', { name: text.back }).click();
    await expect(page).toHaveURL('/requests');
    await expect(tiles).toHaveCount(2);
    await clear(member);
  });
});

// ---------------------------------------------------------------- 頼んだ物の部屋
test.describe('頼んだ物の部屋', () => {
  test('進み具合：運営が入れた物だけを言う。日は、残っている時だけ出す', async ({ page }) => {
    const member = await visitorOf('member');
    const operator = await visitorOf('operator');
    await clear(member);
    const want = mark('進む物');
    const id = await ask(member, { want, price_yen: 3000, now_doing: 'enduring', x_handle: 'someone', why: '机が狭いから' });
    await signInAs(page, PEOPLE.member.login);
    for (const status of ['received', 'read', 'designing', 'making', 'shipped'] as const) {
      if (status !== 'received') expect((await operator.post(`/api/review/wants/${id}/status`, { status })).status).toBe(200);
      await page.goto(`/requests/${id}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(want);
      await expect(big(page)).toHaveText(text.wants.says[status]);
      // まだ始まっていない間は、そう言う。その後は、進んだ日
      if (status === 'received' || status === 'read') await expect(sub(page)).toHaveText(text.wants.notStarted);
      else await expect(sub(page)).toHaveText(/\d{1,2}月\d{1,2}日/);
      // 届く日や、先の段は言わない
      await expect(page.locator('main')).not.toContainText('届きます');
      await expect(act(page)).toHaveCount(0);
    }
    // 進んだ日が残っていない物には、日を作らない
    d1(`UPDATE wants SET status = 'making', status_day = NULL WHERE id = ${quote(id)}`);
    await page.reload();
    await expect(big(page)).toHaveText(text.wants.says.making);
    await expect(sub(page)).toHaveText('');

    // くわしく：自分が書いた物
    await page.getByRole('button', { name: text.more }).click();
    const sheet = page.getByRole('dialog', { name: text.more });
    await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(want);
    for (const words of [text.wants.states.making, text.yen(3000), copy.soon.want.nowDoingOptions.enduring, '@someone', '机が狭いから']) await expect(sheet).toContainText(words);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await clear(member);
  });

  test('返事：来たら、読むボタンが出る。ほかの人が同じ道を開いても、中身は出ない', async ({ page, browser, baseURL }) => {
    const member = await visitorOf('member');
    const operator = await visitorOf('operator');
    await clear(member);
    const want = mark('返事を待つ物');
    const answer = mark('運営の返事');
    const id = await ask(member, { want });
    expect((await reply(operator, id, answer)).status).toBe(200);
    await signInAs(page, PEOPLE.member.login);
    await page.goto('/requests');
    await expect(page.locator('.room-tile')).toContainText(text.wants.reply.came);
    await page.locator('.room-tile').click();
    await page.getByRole('button', { name: text.wants.reply.read }).click();
    const sheet = page.getByRole('dialog', { name: text.more });
    await expect(sheet).toContainText(text.wants.reply.title);
    await expect(sheet).toContainText(answer);

    const context = await browser.newContext({ baseURL });
    const stranger = await context.newPage();
    await keepLocal(stranger);
    await withoutStage(stranger);
    await signInAs(stranger, PEOPLE.pageLeaver.login);
    for (const path of [`/requests/${id}`, `/requests/${NOBODY}`]) {
      await stranger.goto(path);
      await expect(stranger.locator('h1'), path).toHaveText(text.place.missing.title);
      await expect(stranger.locator('body'), path).not.toContainText(want);
      await expect(stranger.locator('body'), path).not.toContainText(answer);
    }
    await stranger.getByRole('button', { name: text.place.missing.back }).click();
    await expect(stranger).toHaveURL('/requests');
    await context.close();
    await clear(member);
  });

  test('取り消す：1度たずねてから消し、わたしの物へ戻る。できなかった時は、そう言う', async ({ page }) => {
    const member = await visitorOf('member');
    await clear(member);
    const id = await ask(member, { want: mark('取り消す物') });
    await signInAs(page, PEOPLE.member.login);
    await page.goto(`/requests/${id}`);
    await page.getByRole('button', { name: text.more }).click();
    const sheet = page.getByRole('dialog', { name: text.more });
    const { ask: asking, label, failed } = text.wants.cancel;
    await sheet.getByRole('button', { name: label }).click();
    await expect(sheet).toContainText(asking.text);
    await sheet.getByRole('button', { name: asking.no }).click();
    await expect(sheet).not.toContainText(asking.text);
    expect(await ownWants(member)).toHaveLength(1);

    await page.route(`**/api/account/wants/${id}`, (route) => (route.request().method() === 'DELETE' ? route.fulfill({ status: 500, json: {} }) : route.fallback()));
    await sheet.getByRole('button', { name: label }).click();
    await sheet.getByRole('button', { name: asking.yes }).click();
    await expect(sheet.getByRole('alert')).toHaveText(failed);
    await page.unroute(`**/api/account/wants/${id}`);
    await sheet.getByRole('button', { name: asking.yes }).click();
    await expect(page).toHaveURL('/requests');
    await expect(page.getByText(text.mine.empty)).toBeVisible();
    expect(await ownWants(member)).toEqual([]);
  });
});

// ---------------------------------------------------------------- 見つける、見せている物
test.describe('見つける', () => {
  const name = (slug: (typeof MADE)[number]['slug']) => text.made.items[slug].name;
  const found = (page: Page) => page.locator('.room-found h2');

  test('となりへ移り、探し、部屋へ入り、同じ所へ戻る。なければ、その言葉で作れる', async ({ page }) => {
    await page.goto('/made');
    await expect(page.locator('h1')).toHaveText(text.find.title);
    await expect(found(page)).toHaveText(name(MADE[1].slug));
    await expect(page.locator('.room-found')).toContainText(sizeText(MADE_FACTS[MADE[1].slug].outer));
    await page.getByRole('button', { name: text.find.next }).click();
    await expect(found(page)).toHaveText(name(MADE[2].slug));
    await page.getByRole('button', { name: text.find.last }).click();
    await page.getByRole('button', { name: text.find.last }).click();
    await expect(found(page)).toHaveText(name(MADE[0].slug));
    // 端では、止まる。矢印のキーでも動く
    await page.getByRole('button', { name: text.find.last }).click();
    await expect(found(page)).toHaveText(name(MADE[0].slug));
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press('ArrowRight');
    await expect(found(page)).toHaveText(name(MADE[1].slug));
    // 立体を見られない人のための、ふつうの一覧
    await expect(page.locator('main ul a')).toHaveText(MADE.map(({ slug }) => name(slug)));

    // 探す：打つそばから絞る。送ると、その物の部屋へ
    await bar(page).fill('ランプ');
    await expect(found(page)).toHaveText(name('lamp'));
    await bar(page).press('Enter');
    await expect(page).toHaveURL('/made/lamp');
    await expect(page).toHaveTitle(text.made.itemTitle(name('lamp')));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name('lamp'));
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL('/made');
    await expect(found(page)).toHaveText(name('lamp'));

    const nothing = mark('空飛ぶ茶わん');
    await bar(page).fill(nothing);
    await expect(found(page)).toHaveText(text.find.none);
    await page.getByRole('button', { name: text.find.clear }).click();
    await expect(found(page)).toHaveText(name(MADE[0].slug));
    await bar(page).fill(nothing);
    await page.getByRole('button', { name: text.find.make }).click();
    await expect(page).toHaveURL(ROOM);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(nothing);
    await expect(big(page)).toHaveText(text.wants.draft.title);
  });

  test('設計した物の部屋：大きさ、基板、部品の数を、設計の出力どおりに言う。値段は言わない。実物の写真でないと言う。「これを頼む」で、下書きから始まる', async ({ page }) => {
    for (const { slug } of MADE) {
      await page.goto(`/made/${slug}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name(slug));
      const facts = MADE_FACTS[slug];
      await expect(sub(page)).toHaveText(sizeText(facts.outer));
      await expect(act(page)).toContainText(text.shown.notYet);
      await page.getByRole('button', { name: text.more }).click();
      const sheet = page.getByRole('dialog', { name: text.more });
      for (const words of [sizeText(facts.outer), text.shown.boardSize(facts.board.w, facts.board.h, facts.board.layers), text.shown.count(facts.parts), text.made.note]) await expect(sheet, slug).toContainText(words);
      expect(`${await page.locator('main').innerText()} ${await sheet.innerText()}`, slug).not.toMatch(/[¥￥円]|\d\s*(g|台)\b/);
    }
    await page.goto('/made/lamp');
    await page.getByRole('button', { name: text.shown.ask }).click();
    await expect(page).toHaveURL(ROOM);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.shown.want(name('lamp')));
    await expect(big(page)).toHaveText(text.wants.draft.title);
  });

  test('実物の大きさ：押すと、どう見えているかを言う。もう一度押すと、戻る', async ({ page }) => {
    await page.goto('/made/lamp');
    const life = page.getByRole('button', { name: text.place.life.label });
    await expect(life).toHaveAttribute('aria-pressed', 'false');
    await life.click();
    await expect(life).toHaveAttribute('aria-pressed', 'true');
    await expect(sub(page)).toHaveText(new RegExp(`${text.place.life.screen}|${text.place.life.card}`));
    await life.click();
    await expect(life).toHaveAttribute('aria-pressed', 'false');
  });

  test('棚の商品：見つけるに並ぶ。部屋では、ひとこと、目安の値段、説明を出す。下ろすと、ないページ', async ({ page }) => {
    await shelve(async () => {
      await page.goto('/made');
      await bar(page).fill('確かめ');
      await expect(found(page)).toHaveText(SHELF.name);
      await page.getByRole('button', { name: text.find.see, exact: true }).click();
      await expect(page).toHaveURL(`/products/${SHELF.id}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(SHELF.name);
      await expect(sub(page)).toHaveText(SHELF.tagline);
      await page.getByRole('button', { name: text.more }).click();
      const sheet = page.getByRole('dialog', { name: text.more });
      await expect(sheet).toContainText(text.shown.guide(SHELF.price_yen));
      await expect(sheet).toContainText(SHELF.body);
      await page.goto(`/en/products/${SHELF.id}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(SHELF.name_en);
      await expect(sub(page)).toHaveText(SHELF.tagline_en);
    });
    expect((await new Visitor().fetch(`/products/${SHELF.id}`)).status).toBe(404);
  });
});

// ---------------------------------------------------------------- 印の紙、下のボタン
test.describe('どの画面にもある物', () => {
  test('印を押すと、Ludion の紙。外を押す、Esc で閉じる。サイトの情報と、もう一方の言語への道がある', async ({ page }) => {
    await page.goto('/made');
    await page.getByRole('button', { name: text.about }).click();
    const sheet = page.getByRole('dialog', { name: text.about });
    await expect(sheet).toContainText(text.sheet.now);
    await expect(sheet.getByRole('link', { name: copy.siteInfo.terms })).toHaveAttribute('href', '/terms');
    await expect(sheet.getByRole('link', { name: copy.siteInfo.privacy })).toHaveAttribute('href', '/privacy');
    await expect(sheet.getByRole('link', { name: copy.language.switchTo })).toHaveAttribute('href', '/en/made');
    // 運営でない人に、運営の画面への道は出さない
    await expect(sheet.getByRole('link', { name: copy.ops.link, exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await page.getByRole('button', { name: text.about }).click();
    await expect(sheet).toBeVisible();
    // 出てすぐの 0.4 秒は、外を押しても受けない（2度続けて押した時のため）
    await expect(async () => {
      await page.mouse.click(4, 4);
      await expect(sheet).toBeHidden({ timeout: 600 });
    }).toPass();
  });

  test('3つのボタン：名前が付き、今いる所に印。ページを読み直さずに移る。部屋では使えない形になる', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => ((window as unknown as { __same: boolean }).__same = true));
    const tabs = page.getByRole('navigation', { name: text.nav.label });
    await expect(tabs.getByRole('link')).toHaveCount(3);
    await expect(tabs.getByRole('link', { name: text.nav.make })).toHaveAttribute('aria-current', 'page');
    await tabs.getByRole('link', { name: text.nav.find }).click();
    await expect(page).toHaveURL('/made');
    await expect(page).toHaveTitle(text.find.pageTitle);
    await expect(tabs.getByRole('link', { name: text.nav.find })).toHaveAttribute('aria-current', 'page');
    await page.getByRole('button', { name: text.find.see, exact: true }).click();
    await expect(page.locator('.room-tabs')).toHaveAttribute('inert', '');
    await page.goBack();
    await expect(page).toHaveURL('/made');
    await tabs.getByRole('link', { name: text.nav.make }).click();
    await expect(page).toHaveURL('/');
    expect(await page.evaluate(() => (window as unknown as { __same?: boolean }).__same)).toBe(true);
    // ない道を開いたら、はじめの画面
    await page.goto('/made');
    await expect(page.locator('.room-person')).toHaveAttribute('href', '/login?next=%2Fmade');
  });
});

// ---------------------------------------------------------------- 2度続けて押した時
test.describe('2度続けて押しても、2度目は、次に出た物に当たらない', () => {
  for (const { width, height } of [WIDTHS[0], WIDTHS[2]]) {
    test(`幅${width}：頼む、見る、戻る、くわしく、取り消す`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const member = await visitorOf('member');
      await clear(member);
      await signInAs(page, PEOPLE.member.login);

      // 消す → 並びに戻るだけ。送るボタンに替わっても、部屋へ飛ばない
      await page.goto('/made');
      await bar(page).fill('ランプ');
      await expect(page.locator('.room-found h2')).toHaveText(text.made.items.lamp.name);
      await page.getByRole('button', { name: text.find.clear }).dblclick();
      await page.waitForTimeout(500);
      await expect(page).toHaveURL('/made');

      // 見る → その物の部屋で止まる。下書きまで進まない
      await page.goto('/made');
      await expect(page.locator('.room-found h2')).toHaveText(text.made.items[MADE[1].slug].name);
      await page.getByRole('button', { name: text.find.see, exact: true }).dblclick();
      await expect(page).toHaveURL(`/made/${MADE[1].slug}`);
      await page.waitForTimeout(500);
      await expect(page).toHaveURL(`/made/${MADE[1].slug}`);

      // くわしくの紙は、開いたまま
      const sheet = page.getByRole('dialog', { name: text.more });
      await page.getByRole('button', { name: text.more }).dblclick();
      await page.waitForTimeout(700);
      await expect(sheet).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();

      // これを頼む → 下書きの部屋で止まる。送らない
      await page.getByRole('button', { name: text.shown.ask }).dblclick();
      await expect(big(page)).toHaveText(text.wants.draft.title);
      await page.waitForTimeout(700);
      await expect(big(page)).toHaveText(text.wants.draft.title);
      expect(await ownWants(member)).toEqual([]);

      // 取り消す → たずねる所で止まる。消えない
      const id = await ask(member, { want: mark('消えない物') });
      await page.goto(`/requests/${id}`);
      await page.getByRole('button', { name: text.more }).click();
      await sheet.getByRole('button', { name: text.wants.cancel.label }).dblclick();
      await expect(sheet).toContainText(text.wants.cancel.ask.text);
      await page.waitForTimeout(500);
      await expect(sheet).toContainText(text.wants.cancel.ask.text);
      expect(await ownWants(member)).toHaveLength(1);
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();

      // 戻る → 前の画面で止まる。印の紙は出ない
      await page.goto('/home');
      await page.locator('.room-more').click();
      await expect(page.getByRole('button', { name: text.back })).toBeVisible();
      await page.getByRole('button', { name: text.back }).dblclick();
      await expect(page.locator('.room-tabs')).not.toHaveAttribute('inert');
      await page.waitForTimeout(500);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await clear(member);
    });
  }
});

// ---------------------------------------------------------------- 画面の検査
test.describe('画面の検査', () => {
  let id = '';
  test.beforeAll(async () => {
    const member = await visitorOf('member');
    await clear(member);
    id = await ask(member, { want: '机の端に付く、小さな明かり。手を近づけると点く。', why: '手元が暗いから', price_yen: 5000 });
    await ask(member, { want: '返事のある頼み' });
    expect((await reply(await visitorOf('operator'), id, 'テストの返事です。')).status).toBe(200);
  });
  test.afterAll(async () => {
    await clear(await visitorOf('member'));
  });

  /** その画面が、出そろうまで待つ */
  const settle = async (page: Page, path: string) => {
    await page.goto(path, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
  };

  for (const { width, height } of WIDTHS) {
    test(`幅${width}：axe の serious と critical が 0、横へのはみ出しが 0、h1 が1つ（日本語と英語）`, async ({ page }) => {
      test.setTimeout(300_000);
      await page.setViewportSize({ width, height });
      await shelve(async () => {
        for (const prefix of ['', '/en']) {
          for (const path of ['/made', '/made/lamp', `/products/${SHELF.id}`, '/login', ...(prefix ? ['/en'] : ['/'])]) {
            const at = path.startsWith(prefix || '/en') && prefix ? path : `${prefix}${path}`;
            await settle(page, at);
            await checkScreen(page, `${at} ${width}（ログインなし）`);
          }
        }
        // 下書きの部屋
        await settle(page, '/');
        await say(page, '左手だけで使う、4 つのキー');
        await expect(act(page)).toBeVisible();
        await checkScreen(page, `下書きの部屋 ${width}`);
      });
      await signInAs(page, PEOPLE.member.login);
      for (const prefix of ['', '/en']) {
        for (const path of ['/home', '/requests', `/requests/${id}`, `/requests/${NOBODY}`]) {
          await settle(page, `${prefix}${path}`);
          await checkScreen(page, `${prefix}${path} ${width}`);
        }
      }
      // 紙：くわしく（取り消しをたずねる形）、Ludion について
      await settle(page, `/requests/${id}`);
      await page.getByRole('button', { name: text.more }).click();
      await page.getByRole('dialog').getByRole('button', { name: text.wants.cancel.label }).click();
      await checkScreen(page, `取り消しをたずねる紙 ${width}`);
      await settle(page, '/home');
      await page.getByRole('button', { name: text.about }).click();
      await expect(page.getByRole('dialog', { name: text.about })).toBeVisible();
      await checkScreen(page, `印の紙 ${width}`);
    });

    test(`幅${width}：読み込みで、画面が動かない（CLS が 0.1 未満）。押す所は 44px 以上`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await watchCls(page);
      const steady = async (path: string) => {
        await settle(page, path);
        await page.waitForTimeout(600);
        expect(await readCls(page), path).toBeLessThan(0.1);
        // 見えている物だけ。言葉の欄の中の丸は、まわりの 6px も押せる（room.css の ::after）
        const small = await page.locator('.room :is(a, button):visible').evaluateAll((nodes) =>
          nodes
            .filter((node) => !node.closest('[inert], .room-only-read, dialog, .room-say'))
            .map((node) => ({ name: (node.getAttribute('aria-label') ?? node.textContent ?? '').slice(0, 20), box: node.getBoundingClientRect(), after: parseFloat(getComputedStyle(node, '::after').inset) || 0 }))
            .filter(({ box, after }) => box.height - Math.min(0, after) * 2 < 43.5 || box.width - Math.min(0, after) * 2 < 43.5)
            .map(({ name, box }) => `${name} ${Math.round(box.width)}x${Math.round(box.height)}`),
        );
        expect(small, path).toEqual([]);
      };
      for (const path of ['/', '/made', '/made/lamp']) await steady(path);
      await signInAs(page, PEOPLE.member.login);
      for (const path of ['/home', '/requests', `/requests/${id}`, '/en/home', '/en/requests']) await steady(path);
    });
  }

  for (const { width, height } of [WIDTHS[0], WIDTHS[2]]) {
    test(`幅${width}：キーボードだけで、どの画面も、始めから終わりまでたどれる。focus の印が見える`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height });
      for (const path of ['/', '/made', '/made/lamp', '/login']) {
        await settle(page, path);
        await walk(page, `${path} ${width}（ログインなし）`);
      }
      await signInAs(page, PEOPLE.member.login);
      for (const path of ['/home', '/requests', `/requests/${id}`, `/requests/${NOBODY}`]) {
        await settle(page, path);
        await walk(page, `${path} ${width}`);
      }
      // 紙を開いている間は、紙の中だけを回る
      await settle(page, `/requests/${id}`);
      await page.getByRole('button', { name: text.more }).click();
      // 下から上がりきるまで待つ
      await page.getByRole('dialog').evaluate((sheet) => Promise.all(sheet.getAnimations().map((animation) => animation.finished)));
      await walk(page, `くわしくの紙 ${width}`);
    });
  }

  test('動きを減らす設定：どの画面も、何も動かし続けない。文は、すぐに替わる', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signInAs(page, PEOPLE.member.login);
    for (const path of ['/home', '/requests', `/requests/${id}`, '/made', '/made/lamp', '/account']) {
      await settle(page, path);
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => document.getAnimations().filter((animation) => animation.playState === 'running').length), path).toBe(0);
    }
  });

  test('立体を出せない端末：知らせのほかに、誤りを残さない。言葉の側だけで、どの画面も使える', async ({ page }) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (['error', 'warning'].includes(message.type()) && !isStageNotice(message.text())) problems.push(message.text());
    });
    for (const path of ['/', '/made', '/made/lamp', '/login']) await settle(page, path);
    await signInAs(page, PEOPLE.member.login);
    for (const path of ['/home', '/requests', `/requests/${id}`, '/account', '/en/home', '/en/account']) await settle(page, path);
    expect(problems).toEqual([]);
  });

  test('ログインしていない人の物は、だれにも結ばれず、ほかの人のわたしの物に出ない', async ({ page }) => {
    const loose = mark('結ばれていない物');
    expect((await send(new Visitor(), { want: loose })).status).toBe(201);
    await signInAs(page, PEOPLE.member.login);
    await settle(page, '/requests');
    await expect(page.locator('.room-tile')).toHaveCount(2);
    await expect(page.locator('main')).not.toContainText(loose);
    d1(`DELETE FROM wants WHERE want = ${quote(loose)}`);
  });
});
