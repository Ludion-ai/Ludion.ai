import { useCopy } from '../../hooks/useCopy';
import type { Hand } from '../../room/power/live';
import { room } from '../../room/room';

/** 手で動かせる所の、読み上げとキーボードの人のためのボタンと、差した先に打たれた字。目に見える方は、立体の物そのもの（room/hands.ts） */
export function Alive({ hands, typed }: { hands: readonly Hand[]; typed: string }) {
  const text = useCopy().room.place.alive;
  const pushed = hands.filter(({ push }) => push);
  const turned = hands.filter(({ turn }) => turn);
  return (
    <>
      {pushed.map(({ part }, index) => (
        <button key={`${part}-press`} type="button" className="room-only-read" onClick={() => room.press(part)}>
          {text.pressPart(index + 1)}
        </button>
      ))}
      {turned.map(({ part }, index) => (
        <span key={`${part}-turn`}>
          <button type="button" className="room-only-read" onClick={() => room.turn(part, -1)}>
            {text.turnLeft(index + 1)}
          </button>
          <button type="button" className="room-only-read" onClick={() => room.turn(part, 1)}>
            {text.turnRight(index + 1)}
          </button>
        </span>
      ))}
      <p className="room-only-read" role="status">
        {typed && text.typed(typed)}
      </p>
    </>
  );
}
