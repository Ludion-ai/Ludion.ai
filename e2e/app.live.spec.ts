// ホーム画面に置いた時の姿：名前、アイコン、枠なしで開くこと、開いた時の行き先。付けるのは中の画面だけ（準備中は gate.soon.spec.ts）。

import { expect, test } from '@playwright/test';
import { PEOPLE } from '../scripts/people.mjs';
import { loginAs } from './people';
import { Visitor } from './visitor';

interface Manifest {
  name: string;
  start_url: string;
  scope: string;
  display: string;
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
}

/** PNG の頭から、大きさを読む */
function sizeOf(png: Buffer): string {
  expect(png.toString('latin1', 1, 4)).toBe('PNG');
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
}

test('中の画面は、ホーム画面に置くと、ブラウザの枠なしで開く。アイコンは、書いてある大きさどおりにある', async () => {
  const guest = new Visitor();
  const file = async (path: string) => {
    const response = await guest.fetch(path);
    expect(response.status, path).toBe(200);
    return { type: response.headers.get('Content-Type') ?? '', bytes: Buffer.from(await response.arrayBuffer()) };
  };
  for (const path of ['/', '/en', '/made', '/login']) {
    const html = await (await guest.fetch(path)).text();
    for (const link of ['<link rel="icon" href="/site/icon.svg" type="image/svg+xml">', '<link rel="apple-touch-icon" href="/site/icon-180.png">', '<link rel="manifest" href="/site/app.webmanifest">']) expect(html, path).toContain(link);
    // 枠の色を書きかえる台本は、色の印より後ろ
    expect(html.indexOf('ld-lamp'), path).toBeGreaterThan(html.indexOf('name="theme-color"'));
  }
  expect((await file('/site/icon.svg')).type).toContain('image/svg+xml');
  expect(sizeOf((await file('/site/icon-180.png')).bytes)).toBe('180x180');

  const { type, bytes } = await file('/site/app.webmanifest');
  expect(type).toMatch(/^application\/(manifest\+)?json/);
  const manifest = JSON.parse(bytes.toString('utf8')) as Manifest;
  expect(manifest).toMatchObject({ name: 'Ludion', display: 'standalone', scope: '/' });
  expect(manifest.icons.some(({ purpose }) => purpose === 'maskable')).toBe(true);
  for (const { src, sizes } of manifest.icons) expect(sizeOf((await file(src)).bytes), src).toBe(sizes);

  // ログインしていれば作る画面へ、していなければログインの画面へ
  expect((await guest.fetch(manifest.start_url)).status).toBe(200);
  const member = new Visitor();
  await loginAs(member, PEOPLE.member.login);
  const opened = await member.fetch(manifest.start_url);
  expect(opened.status).toBe(302);
  expect(opened.headers.get('location')).toBe('/home');
});
