import { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { useCopy } from '../../hooks/useCopy';
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect';
import { useMe } from '../../hooks/useMe';
import { usePageData } from '../../hooks/usePageData';
import { trackLocationChange } from '../../lib/analytics';
import { room } from '../../room/room';
import { AboutSheet } from './AboutSheet';
import { FactsSheet } from './FactsSheet';
import { News } from './News';
import { PaySheet } from './PaySheet';
import { PostSheet } from './PostSheet';
import { SayBar } from './SayBar';
import { ShowSheet } from './ShowSheet';
import { StageHost } from './StageHost';
import { Tabs } from './Tabs';
import { titleUnder } from './title';
import { Top } from './Top';
import { useKit } from './useKit';
import { useLight } from './useLight';
import { useScreen } from './useRoom';
import { useVisualKeys } from './useVisualKeys';
import { viewOf } from './views';

/** 今の画面の題 */
function useTitle(pathname: string): void {
  const text = useCopy().room;
  const { thing } = useScreen();
  const view = viewOf(pathname);
  const shown = thing?.phase === 'shown' && !thing.sample ? thing.name : null;
  const title = view === 'room' ? (shown ? text.made.itemTitle(shown) : text.place.pageTitle) : view === 'mine' ? text.mine.pageTitle : view === 'find' ? text.find.pageTitle : text.home.pageTitle;
  const first = useRef(true);
  useEffect(() => {
    titleUnder(title, first.current);
    first.current = false;
  }, [title]);
}

/**
 * 中の画面の骨組み：1つの台に、1つの物。台は、画面が変わっても残り、物だけが動く。
 * HTML は人によって変えない（本人の物は、載った後に読む）。
 */
export function RoomShell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const page = usePageData();
  const { user } = useMe();
  const { phase, act, night } = useScreen();
  const root = useRef<HTMLDivElement>(null);
  const view = viewOf(pathname);
  const home = user || (page?.kind === 'room' && page.own) ? '/home' : '/';

  useKit();
  useTitle(pathname);
  useVisualKeys(root);
  useLight(night);
  useIsomorphicLayoutEffect(() => {
    room.home = home;
    room.navigate = (path, replace = false) => void navigate(path, { replace });
  }, [home, navigate]);
  useIsomorphicLayoutEffect(() => room.show(view, pathname), [view, pathname]);
  useEffect(() => trackLocationChange(), [pathname]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const typing = event.target instanceof HTMLInputElement;
      if (event.key === 'Escape') {
        if (typing) event.target.blur();
        else if (view === 'room') room.back();
      }
      if (view === 'find' && !typing && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) room.move(event.key === 'ArrowRight' ? 1 : -1);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [view]);

  return (
    <div ref={root} className="room" data-view={view} data-phase={view === 'room' ? (phase ?? undefined) : undefined} data-act={act ? [act.ruler && 'ruler', act.key && 'key'].filter(Boolean).join(' ') : undefined}>
      <StageHost />
      <Top view={view} />
      <main>
        <Outlet />
      </main>
      <SayBar view={view} />
      <Tabs view={view} home={home} />
      <News />
      <PaySheet />
      <PostSheet />
      <FactsSheet />
      <ShowSheet />
      <AboutSheet />
    </div>
  );
}
