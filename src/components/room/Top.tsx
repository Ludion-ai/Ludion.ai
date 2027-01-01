import { useRef } from 'react';
import { Link, useLocation } from 'react-router';
import { useCopy, useLocale } from '../../hooks/useCopy';
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect';
import { useMe } from '../../hooks/useMe';
import { localizedPath } from '../../i18n';
import { room, type Rect, type ViewName } from '../../room/room';
import { LudionMark } from '../LudionMark';
import { Icon } from './icons';
import { SampleMark } from './SampleMark';
import { useScreen } from './useRoom';

const EASE = 'cubic-bezier(.22, 1, .36, 1)';

/** 自分の紙を出す。ログインしていなければ、ログインの画面へ（終わったら、この画面へ戻る） */
function Person() {
  const text = useCopy().room;
  const locale = useLocale();
  const { pathname } = useLocation();
  const { user } = useMe();
  if (user) {
    return (
      <Link to="/account" state={{ depth: 1 }} className="room-round room-person" aria-label={text.account} aria-haspopup="dialog">
        {user.avatar_url ? <img src={user.avatar_url} alt="" width={44} height={44} decoding="async" referrerPolicy="no-referrer" /> : <Icon name="person" />}
      </Link>
    );
  }
  return (
    <a href={`${localizedPath(locale, '/login')}?next=${encodeURIComponent(localizedPath(locale, pathname))}`} className="room-round room-person" aria-label={text.login}>
      <Icon name="person" />
    </a>
  );
}

/** 部屋の名前。言った言葉が、そのまま名前になる。言った直後は、欄の所から飛んでくる。 */
function Title({ text, fly }: { text: string; fly: Rect | null }) {
  const element = useRef<HTMLHeadingElement>(null);
  useIsomorphicLayoutEffect(() => {
    const target = element.current;
    if (!fly || !target || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const range = document.createRange();
    range.selectNodeContents(target);
    const words = range.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    const scale = 17 / parseFloat(getComputedStyle(target).fontSize);
    const x = fly.left - Math.max(words.left, box.left);
    const y = fly.top + fly.height / 2 - (box.top + box.height / 2);
    target.animate([{ transform: `translate(${x}px, ${y}px) scale(${scale})`, fontWeight: 400 }, { transform: 'none' }], { duration: 950, easing: EASE });
  }, [fly, text]);
  return (
    <h1 ref={element} className="room-title">
      {text}
    </h1>
  );
}

/** 上の段：印（Ludion について）、本人。部屋では、戻る、部屋の名前、くわしく。 */
export function Top({ view }: { view: ViewName }) {
  const text = useCopy().room;
  const { thing, fly } = useScreen();
  if (view === 'room') {
    const title = thing ? (thing.title ?? thing.words) : '';
    const facts = thing?.host.facts !== undefined && thing.phase !== 'think' && thing.phase !== 'shape' && thing.phase !== 'check';
    return (
      <header key="place" className="room-top">
        <button type="button" className="room-round" aria-label={text.back} onClick={() => room.back()}>
          <Icon name="back" />
        </button>
        <div className="room-name">
          {title && <Title text={title} fly={fly} />}
          <SampleMark />
        </div>
        <button type="button" className="room-round" aria-label={text.more} aria-haspopup="dialog" inert={!facts} onClick={() => room.sheet('facts')}>
          <Icon name="more" />
        </button>
      </header>
    );
  }
  return (
    <header key="screen" className="room-top">
      <button type="button" className="room-mark" aria-label={text.about} aria-haspopup="dialog" onClick={() => room.sheet('about')}>
        <LudionMark />
      </button>
      <Person />
    </header>
  );
}
