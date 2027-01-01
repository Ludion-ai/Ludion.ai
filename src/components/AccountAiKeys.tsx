import { useState } from 'react';
import { useCopy, useLocale } from '../hooks/useCopy';
import { postDeleteAiKey, type AccountOverview } from '../lib/account';

const WHITE_BUTTON = 'inline-flex h-11 items-center justify-center rounded-control border border-site-line-2 bg-site-bg px-4 text-body font-semibold text-site-fg hover:bg-site-hover disabled:opacity-60';

/** 前のサイトで作った AI の鍵。もう使えないので、消すことだけができる。 */
export function AccountAiKeys({ data, reload }: { data: AccountOverview; reload: () => Promise<void> }) {
  const text = useCopy().account.aiKeys;
  const locale = useLocale();
  const [message, setMessage] = useState<string | null>(null);
  const day = (time: number) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(time);

  const onDelete = async (id: string) => {
    setMessage(null);
    try {
      await postDeleteAiKey(id);
      await reload();
    } catch {
      setMessage(text.removeFailed);
    }
  };

  return (
    <>
      <p className="mt-2 text-small text-site-fg-2">{text.soonNote}</p>
      {data.ai_keys.length === 0 && <p className="mt-3 text-small text-site-fg-2">{text.none}</p>}
      <ul className="mt-3 flex flex-col gap-3">
        {data.ai_keys.map((key) => (
          <li key={key.id} className="flex items-center justify-between gap-3 rounded-control border border-site-line p-3">
            <div className="min-w-0 text-small text-site-fg-2">
              <p className="text-body font-semibold wrap-anywhere text-site-fg">{key.name}</p>
              <p className="mt-0.5">{text.created(day(key.created_at))}</p>
              <p>{key.last_used_at === null ? text.neverUsed : text.lastUsed(day(key.last_used_at))}</p>
            </div>
            <button type="button" aria-label={text.removeLabel(key.name)} onClick={() => onDelete(key.id)} className={`${WHITE_BUTTON} shrink-0`}>
              {text.remove}
            </button>
          </li>
        ))}
      </ul>
      <p role="status" className="mt-2 text-small font-semibold text-site-fg">
        {message}
      </p>
    </>
  );
}
