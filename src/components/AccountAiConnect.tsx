import { useState } from 'react';
import { useCopy, useLocale } from '../hooks/useCopy';
import { postRevokeAiConnection, type AccountOverview } from '../lib/account';

const WHITE_BUTTON = 'inline-flex h-11 items-center justify-center rounded-control border border-site-line-2 bg-site-bg px-4 text-body font-semibold text-site-fg hover:bg-site-hover disabled:opacity-60';

/** 前のサイトでつないだ AI の一覧。つなぐ口はもうないので、切ることだけができる。 */
export function AccountAiConnect({ data, reload }: { data: AccountOverview; reload: () => Promise<void> }) {
  const text = useCopy().account.aiConnect;
  const locale = useLocale();
  const [message, setMessage] = useState<string | null>(null);
  const day = (time: number) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(time);

  const onDisconnect = async (id: string) => {
    setMessage(null);
    try {
      await postRevokeAiConnection(id);
      await reload();
    } catch {
      setMessage(text.disconnectFailed);
    }
  };

  return (
    <>
      <p className="mt-2 text-small text-site-fg-2">{text.soonNote}</p>
      <h3 className="mt-5 font-semibold">{text.connectedHeading}</h3>
      {data.ai_connections.length === 0 && <p className="mt-2 text-small text-site-fg-2">{text.none}</p>}
      <ul className="mt-2 flex flex-col gap-3">
        {data.ai_connections.map((connection) => (
          <li key={connection.id} data-ai-connection={connection.id} className="flex items-center justify-between gap-3 rounded-control border border-site-line p-3">
            <div className="min-w-0 text-small text-site-fg-2">
              <p className="text-body font-semibold wrap-anywhere text-site-fg">{connection.name}</p>
              <p className="mt-0.5">{text.connected(day(connection.created_at))}</p>
              <p>{connection.last_used_at === null ? text.neverUsed : text.lastUsed(day(connection.last_used_at))}</p>
            </div>
            <button type="button" aria-label={text.disconnectLabel(connection.name)} onClick={() => onDisconnect(connection.id)} className={`${WHITE_BUTTON} shrink-0`}>
              {text.disconnect}
            </button>
          </li>
        ))}
      </ul>
      {data.ai_connections.length > 0 && <p className="mt-2 text-small text-site-fg-2">{text.disconnectNote}</p>}
      <p role="status" className="mt-2 text-small font-semibold text-site-fg">
        {message}
      </p>
    </>
  );
}
