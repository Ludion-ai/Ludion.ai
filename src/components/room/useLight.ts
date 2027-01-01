import { useSyncExternalStore } from 'react';
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect';
import { dress, isDark, lamp, type Lamp, onLamp } from '../../room/lamp';

/** 部屋の明かりの、今の選び。Worker が描く時と、載る前は、はじめの選び */
export const useLamp = (): Lamp => useSyncExternalStore(onLamp, lamp, () => 'on');

/** 画面の色を、部屋の明かりに合わせる。out は、その部屋だけ、全部の明かりを消している時 */
export function useLight(out = false): void {
  const dark = useSyncExternalStore(onLamp, isDark, () => false);
  // 載る時の dark は、いつも false。はじめの1枚（worker/ssr.ts）の暗さを消さないように、じかに読む
  useIsomorphicLayoutEffect(() => dress(isDark() || out), [dark, out]);
}
