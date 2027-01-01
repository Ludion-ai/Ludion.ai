import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect';
import { feel } from '../../room/feel';
import { room } from '../../room/room';
import type { Ruler } from '../../room/thing';

const KEYS: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 };

/** ものさし。指で動かす。値と動きは room/ruler.ts、ここは描くだけ。 */
export function RulerBar({ spec }: { spec: Ruler }) {
  const bar = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const output = useRef<HTMLOutputElement>(null);
  const hand = useRef<{ x: number; lastX: number; lastTime: number; speed: number; moved: boolean } | null>(null);
  const count = Math.round((spec.to - spec.from) / spec.step);

  useIsomorphicLayoutEffect(() => {
    const { ruler } = room;
    let last: number | null = null;
    const draw = () => {
      const { value, offset, pitch } = ruler;
      const text = spec.show(value);
      strip.current?.style.setProperty('--pitch', `${pitch}px`);
      if (strip.current) strip.current.style.transform = `translateX(${offset}px)`;
      if (output.current) output.current.textContent = text;
      bar.current?.setAttribute('aria-valuenow', String(Math.round(value * 10) / 10));
      bar.current?.setAttribute('aria-valuetext', text);
      const tick = Math.round((value - spec.from) / spec.step);
      if (last !== null && tick !== last) feel('tick');
      last = tick;
    };
    ruler.onDraw = draw;
    draw();
    return () => {
      if (ruler.onDraw === draw) ruler.onDraw = null;
    };
  }, [spec]);

  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.held = '';
    hand.current = { x: event.clientX, lastX: event.clientX, lastTime: event.timeStamp, speed: 0, moved: false };
    room.ruler.grab();
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const held = hand.current;
    if (!held) return;
    const dx = event.clientX - held.x;
    if (Math.abs(dx) > 3) held.moved = true;
    if (held.moved) room.ruler.drag(dx);
    const time = event.timeStamp - held.lastTime;
    if (time <= 0) return;
    held.speed = held.speed * 0.6 + ((event.clientX - held.lastX) / time) * 0.4;
    held.lastX = event.clientX;
    held.lastTime = event.timeStamp;
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const held = hand.current;
    if (!held) return;
    hand.current = null;
    delete event.currentTarget.dataset.held;
    if (held.moved) room.ruler.release(held.speed);
    else room.ruler.tap(event.clientX - (strip.current?.parentElement?.querySelector('.room-needle')?.getBoundingClientRect().left ?? event.clientX));
  };
  const key = (event: KeyboardEvent) => {
    const { ruler } = room;
    if (event.key in KEYS) ruler.nudge(KEYS[event.key]);
    else if (event.key === 'Home') ruler.toEnd('from');
    else if (event.key === 'End') ruler.toEnd('to');
    else return;
    event.preventDefault();
  };

  return (
    <div
      ref={bar}
      className="room-ruler"
      role="slider"
      tabIndex={0}
      aria-label={spec.label}
      aria-valuemin={spec.from}
      aria-valuemax={spec.to}
      aria-valuenow={spec.from}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
    >
      <output ref={output} />
      <div className="room-ruler-window">
        <div ref={strip} className="room-strip">
          {Array.from({ length: spec.goal ? count : count + 1 }, (_, index) => (
            <i key={index} data-big={index % 5 === 0 ? '' : undefined} style={{ left: `calc(var(--pitch) * ${index})` }} />
          ))}
          {spec.goal && (
            <b style={{ left: `calc(var(--pitch) * ${count})` }}>
              <em>{spec.goal}</em>
            </b>
          )}
        </div>
        <span className="room-needle" />
      </div>
    </div>
  );
}
