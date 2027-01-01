import { useEffect, useRef, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { Sample, SampleMark } from '../../components/room/SampleMark';
import { useShelf } from '../../components/room/useRoom';
import { useCopy } from '../../hooks/useCopy';
import { room } from '../../room/room';
import { isWaiting, type Thing } from '../../room/thing';

/** 一覧の1つ。絵は、立体の側が描く（room/theatre.ts）。押すと、その絵の所から部屋へ飛ぶ。 */
function Tile({ thing, mixed }: { thing: Thing; mixed: boolean }) {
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

/** わたしの物。手元にある物は本物、作っている物は半分、まだの物は透けている。 */
export function MineView() {
  const text = useCopy().room.mine;
  const { things, state } = useShelf();
  const empty = things.length === 0;
  const mixed = things.some(({ sample }) => !sample);
  return (
    <section className="room-mine">
      <h1>
        {text.title}
        <SampleMark />
      </h1>
      {!empty && (
        <ul data-few={things.length < 3 ? '' : undefined}>
          {things.map((thing) => (
            <Tile key={thing.path} thing={thing} mixed={mixed} />
          ))}
        </ul>
      )}
      {state === 'failed' && (
        <div className="room-empty" role="alert">
          <p>{text.failed}</p>
          <button type="button" className="room-key" onClick={() => room.library.again()}>
            {text.again}
          </button>
        </div>
      )}
      {state === 'ready' && empty && (
        <div className="room-empty">
          <p>{text.empty}</p>
          <button type="button" className="room-key" onClick={() => room.navigate(room.home)}>
            {text.start}
          </button>
        </div>
      )}
    </section>
  );
}
