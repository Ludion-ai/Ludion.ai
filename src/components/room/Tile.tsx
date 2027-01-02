import { useEffect, useRef, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { room } from '../../room/room';
import { isWaiting, type Thing } from '../../room/thing';
import { Sample } from './SampleMark';

/** 一覧の1つ。絵は、立体の側が描く（room/theatre.ts）。押すと、その絵の所から部屋へ飛ぶ。mixed は、見本と本物が混ざる一覧か */
export function Tile({ thing, mixed = false }: { thing: Thing; mixed?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { phase } = thing;

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    room.tiles.set(thing, element);
    room.theatre?.repaint();
    return () => {
      room.tiles.delete(thing);
    };
  }, [thing, phase]);

  const open = (event: MouseEvent) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const element = canvas.current;
    room.go(thing, 'jump', element?.getBoundingClientRect() ?? null);
  };

  return (
    <li>
      <Link to={thing.path} className="room-tile" data-waiting={isWaiting(thing) ? '' : undefined} onClick={open}>
        <canvas ref={canvas} aria-hidden="true" />
        <span>{thing.name}</span>
        <small>
          {mixed && thing.sample && <Sample />}
          {thing.host.state(thing)}
        </small>
      </Link>
    </li>
  );
}
