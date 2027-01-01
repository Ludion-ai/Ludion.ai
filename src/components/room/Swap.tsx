import { useRef, useState, type ElementType } from 'react';
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect';

const EASE = 'cubic-bezier(.22, 1, .36, 1)';
const OUT = [{ filter: 'blur(0)' }, { opacity: 0, filter: 'blur(7px)', transform: 'translateY(-7px)' }];
const IN = [{ opacity: 0, filter: 'blur(9px)', transform: 'translateY(9px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }];

interface Props {
  text: string;
  /** 動かさずに差しかえる（つまみを動かしている間） */
  live?: boolean;
  as?: ElementType;
  className?: string;
}

/** 1度に1つの文。替わる時は、前の文がにじんで消え、次の文がにじんで現れる。 */
export function Swap({ text, live = false, as: Tag = 'p', className }: Props) {
  const element = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(text);
  const moving = useRef(false);

  useIsomorphicLayoutEffect(() => {
    const target = element.current;
    if (!target || text === shown) return;
    const still = live || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    moving.current = !still;
    if (still || shown === '') {
      setShown(text);
      return;
    }
    const leaving = target.animate(OUT, { duration: 230, easing: 'ease-in', fill: 'forwards' });
    leaving.onfinish = () => setShown(text);
    return () => {
      leaving.onfinish = null;
      leaving.cancel();
    };
  }, [text, live, shown]);

  useIsomorphicLayoutEffect(() => {
    if (!moving.current || shown === '') return;
    moving.current = false;
    element.current?.animate(IN, { duration: 620, easing: EASE });
  }, [shown]);

  return (
    <Tag ref={element} className={className}>
      {shown}
    </Tag>
  );
}
