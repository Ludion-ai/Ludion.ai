import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, type Location } from 'react-router';
import { useCopy, useLocale } from '../../hooks/useCopy';
import { useMe } from '../../hooks/useMe';
import { useMounted } from '../../hooks/useMounted';
import { localizedPath } from '../../i18n';
import { postRevokeSession } from '../../lib/account';
import { trackLocationChange } from '../../lib/analytics';
import { canBuzz, feel, senses, setSense, type Sense } from '../../room/feel';
import { room } from '../../room/room';
import type { FuturePart } from '../../sample/You';
import { AccountAiConnect } from '../AccountAiConnect';
import { AccountAiKeys } from '../AccountAiKeys';
import { HandleForm, Methods, ProfileForm, Sessions, useAccountOverview } from '../AccountParts';
import { LanguageLink } from '../LanguageLink';
import { Icon } from './icons';
import { LampPick } from './LampPick';
import { Sample } from './SampleMark';
import { onSamples, samplesAreOn, showSamples } from './samples';
import { Sheet } from './Sheet';
import { titleOver } from './title';
import { Toggle } from './Toggle';
import { useShelf } from './useRoom';

const PATH = '/account';
const PARTS = ['profile', 'login', 'sessions', 'ai-connect'] as const;
type Part = (typeof PARTS)[number];

/** この紙の道か */
export const isYou = (pathname: string): boolean => pathname === PATH;

/** この紙に入ってから、いくつ進んだか（閉じる時に、その数だけ戻る）。じかに来た時は 0 */
const depthOf = ({ state }: Location): number => (state as { depth?: number } | null)?.depth ?? 0;

/** 今、開いている中身。ログインの途中から戻ってきた時（?error=、?recovered=）は、その文がある所 */
function partOf({ hash, search }: Location): Part | null {
  const found = PARTS.find((part) => hash === `#${part}`);
  if (found) return found;
  const params = new URLSearchParams(search);
  return params.has('error') || params.has('recovered') ? 'login' : null;
}

function Face({ name, handle, picture }: { name: string | null; handle: string; picture: string | null }) {
  return (
    <header className="room-face">
      {picture ? <img src={picture} alt="" width={88} height={88} decoding="async" referrerPolicy="no-referrer" /> : <i aria-hidden="true">{handle.slice(0, 1).toUpperCase()}</i>}
      <h2>{name ?? `@${handle}`}</h2>
      {name && <p>@{handle}</p>}
    </header>
  );
}

/** これからのアカウントの見本。運営だけが読む */
function useFuture(on: boolean): readonly FuturePart[] {
  const [parts, setParts] = useState<readonly FuturePart[]>([]);
  const samples = useSyncExternalStore(onSamples, samplesAreOn, () => false);
  const open = on && samples;
  // 見本が始まった時と、売れた時に、数を描き直す
  useShelf();
  useEffect(() => {
    if (open) void import('../../sample/You').then(({ FUTURE }) => setParts(FUTURE));
  }, [open]);
  return open ? parts : [];
}

function Row({ part, label, value, depth }: { part: string; label: string; value?: string; depth: number }) {
  return (
    <Link to={`${PATH}#${part}`} state={{ depth: depth === 0 ? 0 : depth + 1 }} className="room-row">
      <span>{label}</span>
      {value && <small>{value}</small>}
      <Icon name="next" />
    </Link>
  );
}

function SenseToggle({ sense, label }: { sense: Sense; label: string }) {
  return (
    <Toggle
      label={label}
      on={senses(sense)}
      onChange={(on) => {
        setSense(sense, on);
        feel('done');
      }}
    />
  );
}

/**
 * 紙の中身。名前、ログイン、端末、この端末の設定。1つ押すと、その中身へ進む。
 * 名前と絵は、骨組みがもう知っている（useMe）ので、すぐに出す。残りは、開いた時に読む。
 */
function You({ location }: { location: Location }) {
  const copy = useCopy();
  const { account: text, room: { you: words, back } } = copy;
  const locale = useLocale();
  const navigate = useNavigate();
  const { user, operator } = useMe();
  const { state, reload } = useAccountOverview();
  const [failed, setFailed] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  /** 一覧の、送っていた所。戻った時に、そこを見せる */
  const kept = useRef(0);
  const future = useFuture(operator && locale === 'ja');
  const coming = future.find(({ key }) => location.hash === `#${key}`);
  const part = partOf(location);
  const inside = coming?.key ?? part;
  const [shown, setShown] = useState({ inside, moved: false });
  if (shown.inside !== inside) setShown({ inside, moved: true });
  const depth = depthOf(location);
  const data = state.status === 'ready' ? state.data : null;
  const profile = data?.profile ?? user;

  useEffect(() => {
    if (!shown.moved || !scroller.current) return;
    scroller.current.scrollTop = shown.inside ? 0 : kept.current;
    scroller.current.focus({ preventScroll: true });
  }, [shown]);

  const up = () => {
    if (depth > 1) void navigate(-1);
    else void navigate(PATH, { replace: true, state: location.state });
  };

  const logout = async () => {
    const here = data?.sessions.find(({ current }) => current);
    if (!here) return;
    setFailed(false);
    try {
      await postRevokeSession(here.id);
      window.location.assign(localizedPath(locale, '/'));
    } catch {
      setFailed(true);
    }
  };

  const titles: Record<Part, string> = { profile: text.profile.heading, login: text.methods.heading, sessions: text.sessions.heading, 'ai-connect': text.aiConnect.heading };
  const body = (of: Part): ReactNode => {
    if (!data) return null;
    if (of === 'login') return <Methods data={data} reload={reload} />;
    // 今の端末を、いちばん上に
    if (of === 'sessions') return <Sessions sessions={[...data.sessions].sort((a, b) => Number(b.current) - Number(a.current))} reload={reload} />;
    if (of === 'profile') {
      return (
        <ProfileForm profile={data.profile}>
          <HandleForm current={data.profile.handle} onChanged={() => void reload()} />
        </ProfileForm>
      );
    }
    return (
      <>
        <AccountAiConnect data={data} reload={reload} />
        <h3>{text.aiKeys.heading}</h3>
        <AccountAiKeys data={data} reload={reload} />
      </>
    );
  };

  const ways = data ? [...data.identities.map(({ provider }) => text.methods.provider[provider]), ...(data.passkeys.length > 0 ? [copy.passkeys.heading] : [])].join(words.and) : undefined;
  const links = data ? data.ai_connections.length + data.ai_keys.length : 0;
  return (
    <div
      ref={scroller}
      className="room-scroll"
      tabIndex={-1}
      onScroll={({ currentTarget }) => {
        if (!inside) kept.current = currentTarget.scrollTop;
      }}
    >
      {inside ? (
        <div key={inside} id={inside} className="room-part" data-coming={coming ? '' : undefined}>
          <header>
            <button type="button" className="room-round" aria-label={back} onClick={up}>
              <Icon name="back" />
            </button>
            <h2>{coming ? coming.label : part && titles[part]}</h2>
          </header>
          {coming ? (
            <>
              {coming.body()}
              <Sample />
            </>
          ) : state.status === 'error' ? (
            <p role="alert">{text.loadError}</p>
          ) : (
            part && body(part)
          )}
        </div>
      ) : (
        <div key="list" className="room-list" data-back={shown.moved ? '' : undefined}>
          {profile && <Face name={profile.display_name} handle={profile.handle} picture={profile.avatar_url} />}
          {state.status === 'error' && <p role="alert">{text.loadError}</p>}
          <nav aria-label={text.heading}>
            <Row part="profile" label={text.profile.heading} depth={depth} />
            <Row part="login" label={words.login} value={ways || undefined} depth={depth} />
            <Row part="sessions" label={words.devices} value={data ? words.count(data.sessions.length) : undefined} depth={depth} />
            {links > 0 && <Row part="ai-connect" label={words.ai} value={String(links)} depth={depth} />}
          </nav>
          {future.length > 0 && (
            <section aria-label={words.coming}>
              <h3>
                {words.coming}
                <Sample />
              </h3>
              {future.map(({ key, label, value }) => (
                <Row key={key} part={key} label={label} value={value()} depth={depth} />
              ))}
            </section>
          )}
          <section aria-label={words.here}>
            <h3>{words.here}</h3>
            <LampPick />
            <SenseToggle sense="sound" label={words.sound} />
            {canBuzz() && <SenseToggle sense="touch" label={words.touch} />}
            <div className="room-row">
              <span>{words.language}</span>
              <LanguageLink className="room-other" />
            </div>
          </section>
          {operator && (
            <section aria-label={copy.ops.link}>
              <h3>{copy.ops.link}</h3>
              <Link to="/admin" reloadDocument className="room-row" data-ops-link>
                <span>{words.ops}</span>
                <Icon name="next" />
              </Link>
              {locale === 'ja' && (
                <Toggle
                  label={words.samples}
                  on={samplesAreOn()}
                  onChange={(on) => {
                    showSamples(on);
                    // 見本の部屋にいたら、その部屋はなくなる
                    if (room.thing?.sample) room.navigate(room.home);
                  }}
                />
              )}
            </section>
          )}
          <footer>
            <button type="button" className="room-key" data-quiet="" disabled={!data} onClick={() => void logout()}>
              {words.logout}
            </button>
            {failed && <p role="alert">{words.logoutFailed}</p>}
            <Link to="/account/delete" reloadDocument>
              {words.leave}
            </Link>
          </footer>
        </div>
      )}
    </div>
  );
}

/**
 * 自分の紙（/account）。下の画面をそのままにして、上に出す。閉じると、元の画面に戻る。
 * じかに来た時（ログインの途中から戻った時など）は、はじめの画面の上に出す。
 */
export function YouSheet({ under }: { under: Location }) {
  const { account } = useCopy();
  const location = useLocation();
  const navigate = useNavigate();
  const open = isYou(location.pathname);
  // 中身はこの端末の選びも出すので、Worker は描かない
  const here = useMounted();
  /** 開いた回と、その時の道。閉じる動きの間も、中身を残す */
  const [last, setLast] = useState<{ visit: number; open: boolean; location: Location } | null>(null);
  if (open && last?.location !== location) setLast({ visit: (last?.visit ?? 0) + (last?.open ? 0 : 1), open: true, location });
  else if (!open && last?.open) setLast({ ...last, open: false });

  useEffect(() => {
    if (!open) return;
    titleOver(account.pageTitle);
    return () => titleOver(null);
  }, [open, account.pageTitle]);
  useEffect(() => trackLocationChange(), [open]);

  const close = () => {
    const depth = depthOf(location);
    if (depth > 0) void navigate(-depth);
    else void navigate(under.pathname, { replace: true });
  };

  return (
    <Sheet label={account.heading} open={here && open} onClose={close} className="room-you">
      {here && last && <You key={last.visit} location={last.location} />}
    </Sheet>
  );
}
