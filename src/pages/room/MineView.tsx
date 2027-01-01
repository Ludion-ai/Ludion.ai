import { SampleMark } from '../../components/room/SampleMark';
import { Tile } from '../../components/room/Tile';
import { useShelf } from '../../components/room/useRoom';
import { useCopy } from '../../hooks/useCopy';
import { room } from '../../room/room';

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
        <ul className="room-tiles" data-few={things.length < 3 ? '' : undefined}>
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
