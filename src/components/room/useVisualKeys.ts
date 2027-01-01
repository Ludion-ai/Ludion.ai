import { useEffect, type RefObject } from 'react';

/** 画面の下から出たキーボードの高さを、--room-keys に置く（言葉の欄が、その上に乗る）。 */
export function useVisualKeys(target: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => {
      const hidden = window.innerHeight - view.height - view.offsetTop;
      // 指で寄せた時と、上下の帯の出入りは、キーボードではない
      target.current?.style.setProperty('--room-keys', `${view.scale === 1 && hidden > 80 ? Math.round(hidden) : 0}px`);
    };
    view.addEventListener('resize', measure);
    view.addEventListener('scroll', measure);
    return () => {
      view.removeEventListener('resize', measure);
      view.removeEventListener('scroll', measure);
    };
  }, [target]);
}
