import { useEffect, useRef } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { useCopy } from '../hooks/useCopy';
import { useLens } from '../hooks/useLens';
import { MeProvider, useMe } from '../hooks/useMe';
import { trackLocationChange } from '../lib/analytics';
import { LanguageLink } from './LanguageLink';

const FOOT_LINK = 'inline-flex h-11 items-center rounded-key text-small text-site-fg-2 hover:text-site-fg hover:underline';
const HEAD_LINK = 'inline-flex h-11 items-center rounded-key px-1 text-body text-site-stage-fg-2 hover:text-site-stage-fg';
/** 地の色の帯。骨組みの左右の余白の外まで広げる（準備中のページの段）。 */
export const BAND = '-mx-6 px-6 md:-mx-10 md:px-10';
/** 上の帯の下に入りこむ段（暗い舞台）の、上の余白。帯（上の空き 12px + 高さ 56px）の分と、その下の空き。 */
export const UNDER_BAR = 'pt-28 md:pt-36 xl:pt-40';

function Frame() {
  const copy = useCopy();
  const { operator } = useMe();
  const location = useLocation();
  const bar = useRef<HTMLDivElement>(null);
  useLens(bar, { bezel: 14, scale: 30 });
  useEffect(() => trackLocationChange(), [location]);

  return (
    <div data-soon className="flex min-h-dvh flex-col">
      {/* 浮いたガラスのカプセル（暗い舞台の上） */}
      <header className="pointer-events-none sticky top-3 z-30 mt-3 flex h-bar justify-center px-3 md:px-6">
        <div ref={bar} data-bar className="glass-dark pointer-events-auto flex h-full w-full max-w-[1120px] items-center justify-between gap-2 rounded-chip pr-1.5 pl-5 md:pr-2 md:pl-7">
          {/* / は、人によって出すものが違う。Worker に決めさせるので、いつも読み直す */}
          <Link to="/" reloadDocument className="rounded-key text-logo font-extrabold tracking-logo text-site-stage-fg">
            {copy.brand}
          </Link>
          <div className="flex items-center gap-3 md:gap-6">
            <LanguageLink className={`${HEAD_LINK} font-semibold`} />
          </div>
        </div>
      </header>
      {/* 段を地の色で分けるページ（data-bands）は、最初の段が上の帯の下に入りこみ、最後の段が下の帯に付く。ほかのページは、上下に余白を取る */}
      <main className="min-w-0 flex-1 px-6 pb-28 has-[[data-bands]]:-mt-[68px] has-[[data-bands]]:pb-0 md:px-10 md:pb-40">
        <Outlet />
      </main>
      <footer data-foot className="bg-site-field px-6 py-8 md:px-10 md:py-10">
        <nav aria-label={copy.siteInfo.label} className="mx-auto grid max-w-[980px] grid-cols-[auto_auto] justify-center gap-x-10 sm:flex sm:flex-wrap sm:gap-x-6">
          <Link to="/privacy" className={FOOT_LINK}>
            {copy.siteInfo.privacy}
          </Link>
          <Link to="/about" className={FOOT_LINK}>
            {copy.siteInfo.about}
          </Link>
          <Link to="/terms" className={FOOT_LINK}>
            {copy.siteInfo.terms}
          </Link>
          {/* 今の利用者のため。ログインしていなければ、行った先がログインの画面へ送る */}
          <Link to="/account" reloadDocument className={FOOT_LINK}>
            {copy.soon.account}
          </Link>
          {operator && (
            <Link to="/admin" reloadDocument data-ops-link className={FOOT_LINK}>
              {copy.ops.link}
            </Link>
          )}
        </nav>
      </footer>
    </div>
  );
}

/**
 * 準備中のページの骨組み。上は、浮いたガラスのカプセル（名前、言語）。下に、サイトの情報の静かな帯。
 * HTML は人によって変えない（運営かどうかは、載った後に /api/me で読む）。
 */
export function SoonShell() {
  return (
    <MeProvider>
      <Frame />
    </MeProvider>
  );
}

/** 文のページ（ログイン、アカウント、プライバシーなど）の幅。まん中に置く。 */
export function SoonNarrow() {
  return (
    <div className="mx-auto w-full max-w-[640px] pt-10 md:pt-16">
      <Outlet />
    </div>
  );
}
