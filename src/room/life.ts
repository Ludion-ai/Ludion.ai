// 実物の大きさ。スマホとタブレットでは、画面の上で、そのままの大きさに見せる。
// PC の画面は、本当の大きさが分からないので、だれでも知っているカードを横に置いて比べる。

/** 画面の 1mm の幅（px）。ブラウザは教えてくれないので、今の機械の点の細かさから見積もる（数 % ずれる）。分からなければ 0 */
export function pixelsPerMm(): number {
  if (!window.matchMedia('(pointer: coarse)').matches) return 0;
  const width = Math.min(window.screen.width, window.screen.height);
  if (width >= 768) return 5.2;
  if (width >= 700) return 6.4;
  if (/iPhone/.test(navigator.userAgent)) {
    if (window.devicePixelRatio < 3) return 6.42;
    return width === 375 ? 6.25 : 6.04;
  }
  return width < 375 ? 5.6 : 6.1;
}
