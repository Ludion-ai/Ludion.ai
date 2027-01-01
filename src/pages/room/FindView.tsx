import { Link } from 'react-router';
import { Icon } from '../../components/room/icons';
import { SampleMark } from '../../components/room/SampleMark';
import { Swap } from '../../components/room/Swap';
import { useScreen } from '../../components/room/useRoom';
import { useCopy } from '../../hooks/useCopy';
import { usePageData } from '../../hooks/usePageData';
import { MADE } from '../../made';
import { room } from '../../room/room';

/** 見つける。本当の大きさの比で、1つの台に並ぶ。真ん中の物の名前だけを言う。 */
export function FindView() {
  const text = useCopy().room;
  const page = usePageData();
  const { found, none } = useScreen();
  const products = page?.kind === 'room' ? page.products : [];
  return (
    <section className="room-find">
      <h1>
        {text.find.title}
        <SampleMark />
      </h1>
      <div className="room-found">
        <Swap as="h2" text={none ? text.find.none : (found?.name ?? '')} />
        <Swap text={none ? '' : (found?.line ?? '')} />
        {found?.maker && (
          <p className="room-maker">
            <button type="button" aria-label={text.find.more(found.maker)} onClick={() => room.seek(found.maker ?? '')}>
              {text.find.by(found.maker)}
            </button>
            {found.price && <span>{found.price}</span>}
          </p>
        )}
        {found ? (
          <div className="room-steps">
            <button type="button" className="room-round" aria-label={text.find.last} onClick={() => room.move(-1)}>
              <Icon name="back" />
            </button>
            <button type="button" className="room-key" onClick={() => room.visit()}>
              {text.find.see}
            </button>
            <button type="button" className="room-round" aria-label={text.find.next} onClick={() => room.move(1)}>
              <Icon name="next" />
            </button>
          </div>
        ) : (
          none && (
            <button type="button" className="room-key" onClick={() => room.onTake?.()}>
              {text.find.make}
            </button>
          )
        )}
      </div>
      {/* 読み上げの人と、探しに来る機械のための、ふつうの一覧。目に見えないので、Tab では止まらない */}
      <ul className="room-only-read">
        {MADE.map(({ slug }) => (
          <li key={slug}>
            <Link to={`/made/${slug}`} tabIndex={-1}>{text.made.items[slug].name}</Link>
          </li>
        ))}
        {products.map(({ id, name }) => (
          <li key={id}>
            <Link to={`/products/${id}`} tabIndex={-1}>{name}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
