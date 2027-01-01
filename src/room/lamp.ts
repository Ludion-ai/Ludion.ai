// 部屋の明かり。この端末だけの選びで、どの画面にも効く。はじめは、ついている。
// 物の部屋で「電気を消して」と言った時は、これとは別に、その部屋だけがもっと暗くなる（room.ts の night）。

/** つける、端末のダークモードに合わせる、消す */
export const LAMPS = ['on', 'auto', 'off'] as const;
export type Lamp = (typeof LAMPS)[number];

/** worker/ssr.ts が、はじめの1枚を描く前に、同じ名前で読む */
const KEY = 'ld-lamp';
const DARK = '(prefers-color-scheme: dark)';
const listeners = new Set<() => void>();
/** 残せないブラウザでは、読み直すまで、ここに覚えておく */
let kept: Lamp = 'on';

export function lamp(): Lamp {
  try {
    const found = localStorage.getItem(KEY);
    return LAMPS.find((one) => one === found) ?? 'on';
  } catch {
    return kept;
  }
}

export function setLamp(next: Lamp): void {
  kept = next;
  try {
    if (next === 'on') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
  } catch {
    // kept が持っている
  }
  for (const listener of [...listeners]) listener();
}

/** 明かりが消えているか */
export function isDark(): boolean {
  const now = lamp();
  return now === 'off' || (now === 'auto' && window.matchMedia(DARK).matches);
}

/** 選びが変わった時と、端末のダークモードが変わった時と、ほかの窓で変えた時に呼ぶ */
export function onLamp(listener: () => void): () => void {
  const sky = window.matchMedia(DARK);
  listeners.add(listener);
  sky.addEventListener('change', listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    sky.removeEventListener('change', listener);
    window.removeEventListener('storage', listener);
  };
}

/** 画面の色を、夜にする、昼に戻す（色は room.css）。ブラウザの枠の色も合わせる */
export function dress(night: boolean): void {
  document.documentElement.toggleAttribute('data-night', night);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', night ? '#000000' : '#ffffff');
}
