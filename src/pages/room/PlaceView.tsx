import { useLocation } from 'react-router';
import { Act } from '../../components/room/Act';
import { Alive } from '../../components/room/Alive';
import { AtHome, opensAr } from '../../components/room/AtHome';
import { Icon } from '../../components/room/icons';
import { Swap } from '../../components/room/Swap';
import { useScreen } from '../../components/room/useRoom';
import { useCopy } from '../../hooks/useCopy';
import { usePageData } from '../../hooks/usePageData';
import { pixelsPerMm } from '../../room/life';
import { room } from '../../room/room';
import type { Phase } from '../../room/thing';

/** 大きさが決まっていて、そのまま見える段 */
const SOLID: readonly Phase[] = ['ok', 'here', 'shown'];

/** 物の部屋。大きい文が1つ、小さい文が1つ、手を動かす所が1つ。 */
export function PlaceView() {
  const text = useCopy().room.place;
  const page = usePageData();
  const { pathname } = useLocation();
  const { thing, phase, lines, live, said, act, missing, life, hands, used, proof, typed, turned } = useScreen();

  if (missing || (!thing && page?.kind === 'not-found')) {
    const shop = !pathname.startsWith('/requests');
    return (
      <section className="room-place">
        <div className="room-words">
          <h1 className="room-big">{text.missing.title}</h1>
          <p className="room-sub">{text.missing.body}</p>
        </div>
        <div className="room-act">
          <div className="room-offer">
            <button type="button" className="room-key" onClick={() => room.navigate(shop ? '/made' : '/requests', true)}>
              {shop ? text.missing.find : text.missing.back}
            </button>
          </div>
        </div>
      </section>
    );
  }

  // 載る前と、物が来るまでは、Worker が入れた文を出しておく
  const first = !thing && page?.kind === 'room' ? page.first : null;
  const { big, sub } = first ?? lines;
  // 手で動かした、その答え。ふだんの文より先に見せる
  const now = text.alive.turned(turned);
  const turns = hands.some(({ turn }) => turn);
  const presses = hands.some(({ push }) => push);
  const ask = hands.length > 0 && !used ? text.alive[turns && presses ? 'both' : turns ? 'turn' : 'press'] : proof ? text.alive.proof : null;
  // 名前のない部屋（だれも頼んでいない物）では、大きい文が題になる
  const heading = first !== null || thing?.title === '';
  return (
    <section className="room-place">
      <div className="room-words" aria-live={live ? 'off' : 'polite'}>
        <Swap as={heading ? 'h1' : 'p'} className="room-big" text={now || big} live={live || now !== ''} />
        <Swap className={`room-sub${said ? ' room-said' : ''}`} text={said ? sub : (ask ?? sub)} live={live} />
      </div>
      <Alive hands={hands} typed={typed} />
      {phase === 'box' && (
        <button type="button" className="room-only-read" onClick={() => room.openLid()}>
          {text.lid}
        </button>
      )}
      {thing?.shape && phase && SOLID.includes(phase) && (
        <button
          type="button"
          className="room-round room-life"
          aria-label={text.life.label}
          aria-pressed={life}
          onClick={() => {
            room.measure(!life);
            if (!life) room.whisper(pixelsPerMm() ? text.life.screen : text.life.card);
          }}
        >
          <Icon name="size" />
        </button>
      )}
      {life && thing && opensAr() && <AtHome key={`${thing.path}:${thing.tone}:${thing.value}`} thing={thing} />}
      <Act key={`${thing?.path}:${phase}`} act={act} />
    </section>
  );
}
