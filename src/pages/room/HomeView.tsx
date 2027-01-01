import { Link } from 'react-router';
import { Icon } from '../../components/room/icons';
import { useShelf } from '../../components/room/useRoom';
import { useCopy } from '../../hooks/useCopy';
import { room } from '../../room/room';
import { isOpen } from '../../room/thing';

/** 作る。問いが1つと、書く所（components/room/SayBar.tsx）が1つ。続きがある物は、下に1つだけ。 */
export function HomeView() {
  const text = useCopy().room.home;
  const { things } = useShelf();
  const thing = things.find(isOpen);
  return (
    <section className="room-home">
      <h1>{text.title}</h1>
      {thing && (
        <Link
          to={thing.path}
          className="room-more"
          onClick={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey) return;
            event.preventDefault();
            room.go(thing);
          }}
        >
          <span>{thing.name}</span>
          <small>{thing.host.state(thing)}</small>
          <Icon name="next" />
        </Link>
      )}
    </section>
  );
}
