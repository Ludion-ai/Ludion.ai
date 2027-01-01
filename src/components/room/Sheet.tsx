import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';

/** 閉じる動きの長さ（room.css の room-fall と同じ） */
const LEAVES = 260;
/** これより下へ引いて離すと、閉じる（px） */
const DRAG_CLOSES = 90;

interface Props {
  label: string;
  open: boolean;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}

/**
 * 下から出る紙（PC では真ん中）。中身は、閉じる動きが終わるまで残す。
 * 外を押す、Esc、上のつまみを下へ引く、のどれでも閉じる。
 */
export function Sheet({ label, open, onClose, className = '', children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const start = useRef<number | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open) {
      setLeaving(false);
      if (element.open) return;
      element.showModal();
      // 紙そのものに置く。中の押す所に、はじめから枠を出さない
      element.focus({ preventScroll: true });
      element.scrollTop = 0;
      return;
    }
    if (!element.open) return;
    setLeaving(true);
    const timer = window.setTimeout(() => {
      element.close();
      element.style.translate = '';
      setLeaving(false);
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 20 : LEAVES);
    return () => window.clearTimeout(timer);
  }, [open]);

  const press = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target !== dialog.current) return;
    const { left, right, top, bottom } = dialog.current.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onClose();
  };

  const grab = (event: PointerEvent<HTMLElement>) => {
    start.current = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const drag = (event: PointerEvent) => {
    if (start.current === null || !dialog.current) return;
    dialog.current.style.translate = `0 ${Math.max(0, event.clientY - start.current)}px`;
  };
  const drop = (event: PointerEvent) => {
    if (start.current === null || !dialog.current) return;
    const far = event.clientY - start.current;
    start.current = null;
    if (far > DRAG_CLOSES) onClose();
    else dialog.current.style.translate = '';
  };

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      aria-label={label}
      data-leaving={leaving ? '' : undefined}
      className={`room-sheet ${className}`}
      onClick={press}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <i className="room-grip" aria-hidden="true" onPointerDown={grab} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop} />
      {children}
    </dialog>
  );
}
