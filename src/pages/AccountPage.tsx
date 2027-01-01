import { ChevronRight } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { AccountAiConnect } from '../components/AccountAiConnect';
import { AccountAiKeys } from '../components/AccountAiKeys';
import { HandleForm, Methods, PRIMARY_BUTTON, ProfileForm, Sessions, useAccountOverview, WHITE_BUTTON } from '../components/AccountParts';
import { ReauthActions } from '../components/AccountPasskeys';
import { Avatar } from '../components/Avatar';
import { useCopy, useLocale } from '../hooks/useCopy';
import { useResetTitle } from '../hooks/useResetTitle';
import { useInside } from '../hooks/useSiteView';
import { localizedPath } from '../i18n';
import { postDeleteAccount } from '../lib/account';

function Section({ id, heading, children }: { id?: string; heading: string; children: ReactNode }) {
  return (
    <section id={id} className="mt-8 scroll-mt-4 border-t border-site-line pt-6">
      <h2 className="text-subhead font-semibold">{heading}</h2>
      {children}
    </section>
  );
}

/** アカウントのページ（準備中の形）。スマホを先に作る。項目は上から順。 */
export function AccountPage() {
  const copy = useCopy();
  const text = copy.account;
  const { state, reload } = useAccountOverview();
  useResetTitle();
  useEffect(() => {
    document.title = text.pageTitle;
  }, [text.pageTitle]);
  // 中身は読み込みの後に出るので、#ai-connect（左のナビの「AI のつなぎ方」）へは出た後に移る
  const ready = state.status === 'ready';
  useEffect(() => {
    if (ready && window.location.hash === '#ai-connect') document.getElementById('ai-connect')?.scrollIntoView();
  }, [ready]);

  return (
    <div className="max-w-[640px] pb-8 text-body text-site-fg md:pt-[27px]">
      <h1 className="text-title font-bold">{text.heading}</h1>
      {state.status === 'error' && <p className="py-20 text-center text-site-fg-2">{text.loadError}</p>}
      {state.status === 'ready' && (
        <>
          <section className="mt-6">
            <h2 className="sr-only">{text.profile.heading}</h2>
            <div className="flex items-center gap-4">
              <Avatar url={state.data.profile.avatar_url} handle={state.data.profile.handle} size={64} />
              <div className="min-w-0">
                <p className="text-subhead font-semibold wrap-anywhere">{state.data.profile.display_name ?? `@${state.data.profile.handle}`}</p>
                <p className="text-site-fg-2">@{state.data.profile.handle}</p>
              </div>
            </div>
            <ProfileForm profile={state.data.profile}>
              <HandleForm current={state.data.profile.handle} onChanged={() => void reload()} />
            </ProfileForm>
          </section>

          <Section heading={text.methods.heading}>
            <Methods data={state.data} reload={reload} />
          </Section>

          {/* 左のナビの「AI のつなぎ方」がここへ来る */}
          <Section id="ai-connect" heading={text.aiConnect.heading}>
            <AccountAiConnect data={state.data} reload={reload} />
          </Section>

          <Section heading={text.aiKeys.heading}>
            <AccountAiKeys data={state.data} reload={reload} />
          </Section>

          <Section heading={text.sessions.heading}>
            <Sessions sessions={state.data.sessions} reload={reload} />
          </Section>

          <Section heading={text.remove.heading}>
            <Link to="/account/delete" className="mt-2 flex h-11 items-center justify-between rounded-control px-1 hover:bg-site-hover">
              <span>{text.remove.link}</span>
              <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" className="text-site-fg-2" />
            </Link>
          </Section>
        </>
      )}
    </div>
  );
}

/** 退会の確認。何が消えるかを出し、直近10分以内のログインがあるときだけ消せる。 */
export function AccountDeletePage() {
  const copy = useCopy();
  const locale = useLocale();
  const text = copy.account.remove;
  const { pathname } = useLocation();
  const inside = useInside();
  const [params] = useSearchParams();
  const { state, reload } = useAccountOverview();
  const [failed, setFailed] = useState(false);
  useResetTitle();
  useEffect(() => {
    document.title = text.pageTitle;
  }, [text.pageTitle]);

  const onDelete = async () => {
    setFailed(false);
    try {
      const answer = await postDeleteAccount();
      if (answer === 'ok') window.location.assign(localizedPath(locale, '/'));
      else await reload();
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="max-w-[640px] pb-8 text-body text-site-fg md:pt-[27px]">
      <h1 className="text-title font-bold">{text.heading}</h1>
      {state.status === 'error' && <p className="py-20 text-center text-site-fg-2">{copy.account.loadError}</p>}
      {state.status === 'ready' && (
        <>
          <p className="mt-4">{text.intro(state.data.profile.handle)}</p>
          <h2 className="mt-6 text-subhead font-semibold">{text.goneHeading}</h2>
          <ul className="mt-3 flex list-disc flex-col gap-2 pl-5">
            {text.gone.map((item) => (
              <li key={item}>{item}</li>
            ))}
            {state.data.works_count > 0 && <li className="font-semibold">{text.goneWorks(state.data.works_count)}</li>}
          </ul>
          <h2 className="mt-6 text-subhead font-semibold">{text.staysHeading}</h2>
          <ul className="mt-3 flex list-disc flex-col gap-2 pl-5">
            {text.stays.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <div className="mt-8 flex flex-col gap-3">
            {params.get('error') === 'reauth_mismatch' && (
              <p role="alert" className="font-semibold">
                {text.reauthMismatch}
              </p>
            )}
            {state.data.recent_auth ? (
              <button type="button" onClick={onDelete} className={PRIMARY_BUTTON}>
                {text.confirm}
              </button>
            ) : (
              <>
                <p>{text.reauthNote}</p>
                <ReauthActions data={state.data} next={localizedPath(locale, pathname)} onDone={reload} className={PRIMARY_BUTTON} />
              </>
            )}
            {/* 中の形では、自分の紙は、はじめの画面の上に出す */}
            <Link to="/account" reloadDocument={inside} className={WHITE_BUTTON}>
              {text.cancel}
            </Link>
            <p role="status" className="text-small font-semibold">
              {failed && text.failed}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
