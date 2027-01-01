import { useEffect, useRef } from 'react';
import { room } from '../../room/room';

/** 立体の側（three.js）は重いので、字と欄が出た後に読む */
const loadTheatre = () => import('../../room/theatre');

/** 立体を描く面と、物を置く四角。四角の場所と大きさは CSS（room.css の .room-spot）が決める。 */
export function StageHost() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const spot = useRef<HTMLElement>(null);

  useEffect(() => {
    let gone = false;
    let clock = 0;
    let dispose = () => undefined as void;
    loadTheatre()
      .then(({ Theatre }) => {
        if (gone || !canvas.current || !spot.current) return;
        const theatre = new Theatre(room, canvas.current, spot.current);
        dispose = () => theatre.dispose();
      })
      .catch((error: unknown) => {
        if (gone) return;
        // 立体を出せない端末でも、言葉の側は進む
        console.error('立体を出せない', error);
        clock = window.setInterval(() => room.tick(0.1), 100);
      });
    return () => {
      gone = true;
      dispose();
      window.clearInterval(clock);
    };
  }, []);

  return (
    <>
      <canvas ref={canvas} className="room-stage" aria-hidden="true" />
      <i ref={spot} className="room-spot" aria-hidden="true" />
    </>
  );
}
