// ページの題。下の画面の題と、その上に出た紙の題を、両方持つ。紙が閉じたら、下の画面の題に戻す。
// 頼んだ言葉は入れない（題は GA4 に届くため）。

let under: string | null = null;
let over: string | null = null;

function write(): void {
  const title = over ?? under;
  if (title !== null) document.title = title;
}

/** 下の画面の題。読み込んだページの題は、Worker が入れてあるので、1回目は覚えるだけ */
export function titleUnder(title: string, loaded: boolean): void {
  under = title;
  if (!loaded) write();
}

/** 紙の題。閉じたら null */
export function titleOver(title: string | null): void {
  over = title;
  write();
}
