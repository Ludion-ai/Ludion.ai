// 見つけるの探し方：言葉から、置く場所の広さと、払える額を読むこと。画面での動きは find.live.spec.ts。

import { expect, test } from '@playwright/test';
import { fits, isHalf, read } from '../src/room/search';

const ANY = Infinity;
const search = (part: Partial<ReturnType<typeof read>> = {}) => ({ words: [], space: null, yen: null, ...part });

test('広さ：1つの数は、どの向きもそこまで。2つは置く面、3つは箱、向きの名前が付けば、その向きだけ', () => {
  for (const words of ['5cm', '５ｃｍ', '5 ㎝', '50mm', '5センチ', '5せんち', '5cm以下', '5 cm の所に入る物', '5cmの隙間に入る', '5 cm 以内に収まる製品', '寸法 5cm 以下の製品', 'fits in 5 cm', 'under 5 cm', 'Products that fit within 5 cm']) expect(read(words), words).toEqual(search({ space: [50, 50, 50] }));
  for (const words of ['20×15cm', '20x15 cm', '20cm×15cm', '200mm×15cm', '幅20cm 奥行き15cm', '幅は20cm、奥行は15cm']) expect(read(words), words).toEqual(search({ space: [200, 150, ANY] }));
  expect(read('20×15×8cm')).toEqual(search({ space: [200, 150, 80] }));
  expect(read('高さ3cm')).toEqual(search({ space: [ANY, ANY, 30] }));
  expect(read('1.5m').space).toEqual([1500, 1500, 1500]);
  expect(read('4 inches').space?.[0]).toBeCloseTo(101.6);
});

test('額：円と、万と、千。名前の言葉とまぜてもよい', () => {
  for (const words of ['3000円', '3,000円まで', '予算 3,000円以内', '3000円以下で購入できる製品', '￥3000', '3千円以内', '3000 yen']) expect(read(words), words).toEqual(search({ yen: 3000 }));
  expect(read('1万5千円').yen).toBe(15_000);
  expect(read('5cm 3000円の時計')).toEqual({ words: ['時計'], space: [50, 50, 50], yen: 3000 });
  expect(read('ランプ 10cm')).toEqual(search({ words: ['ランプ'], space: [100, 100, 100] }));
});

test('単位のない数と、単位だけの字は、ふつうの言葉', () => {
  for (const words of ['qi2', '4', '2x4', 'メートル', '円い', 'm']) expect(read(words), words).toMatchObject({ space: null, yen: null });
  expect(read('4つのキー').words).toEqual(['4ツノキー']);
  expect(read('  ')).toEqual(search());
});

test('数の途中の字は、まだ言い終わっていないと見る', () => {
  for (const words of ['5', '5.', '5c', '5 m', '20×1', '20×15c', '幅20', '3千', '時計 10', '5セン']) expect(isHalf(words), words).toBe(true);
  for (const words of ['', '5cm', '20×15cm', '3000円', 'qi2', 'usb-c', '時計', '5 つ', 'e2e-form-12']) expect(isHalf(words), words).toBe(false);
});

test('置けるか：上から見た向きは回してよい。高さは、回さない', () => {
  expect(fits([62, 45, 27], [45, 62, ANY])).toBe(true);
  expect(fits([62, 45, 27], [50, 50, 50])).toBe(false);
  expect(fits([62, 45, 27], [ANY, ANY, 26])).toBe(false);
  expect(fits([50, 50, 50], [50, 50, 50])).toBe(true);
});
