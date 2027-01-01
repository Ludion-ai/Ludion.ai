/** 運営の画面で、見本を出すか。この端末だけの選び。はじめは出す */
const KEY = 'ld-show-samples';
const listeners = new Set<() => void>();

export const onSamples = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function samplesAreOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function showSamples(on: boolean): void {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, '0');
  } catch {
    // 置けないブラウザでは、いつも出す
  }
  for (const listener of [...listeners]) listener();
}
