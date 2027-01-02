import { useEffect, useState } from 'react';
import { useCopy } from '../../hooks/useCopy';
import { room } from '../../room/room';
import { isShowable, type Deed, type Facts, type Thing } from '../../room/thing';
import { Sheet } from './Sheet';
import { useScreen } from './useRoom';

/** くわしくの下の、する事。戻せない事だけ、1度確かめる。 */
function Deeds({ deeds }: { deeds: readonly Deed[] }) {
  const [asking, setAsking] = useState<Deed | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (deed: Deed) => {
    setBusy(true);
    setError(null);
    const failed = await deed.run();
    setBusy(false);
    if (failed) setError(failed);
    else if (deed.ask) room.sheet(null);
  };

  return (
    <div className="room-deeds">
      {asking?.ask ? (
        <>
          <p>{asking.ask.text}</p>
          <div>
            <button type="button" className="room-key" disabled={busy} onClick={() => void run(asking)}>
              {asking.ask.yes}
            </button>
            <button type="button" className="room-key" data-quiet="" disabled={busy} onClick={() => setAsking(null)}>
              {asking.ask.no}
            </button>
          </div>
        </>
      ) : (
        deeds.map((deed) => (
          <button key={deed.key} type="button" disabled={busy} onClick={() => (deed.ask ? setAsking(deed) : void run(deed))}>
            {deed.label}
          </button>
        ))
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

/** どの物にもある、する事。立体を出せない端末では、絵も作れない */
const common = (thing: Thing, staged: boolean, label: string): Deed[] =>
  staged && isShowable(thing)
    ? [
        {
          key: 'show',
          label,
          run: () => {
            room.sheet('show');
            return null;
          },
        },
      ]
    : [];

/** くわしく：確かな数と、まだの事。 */
export function FactsSheet() {
  const { thing, sheet, lines, staged } = useScreen();
  const { more, show } = useCopy().room;
  const open = sheet === 'facts';
  const [paper, setPaper] = useState<{ title: string; facts: Facts; deeds: readonly Deed[] } | null>(null);

  useEffect(() => {
    // 返事や立体が後から届いたら（lines、staged が変わる）、中身も替える
    if (!open || !thing?.host.facts) return;
    const facts = thing.host.facts(thing);
    setPaper({ title: thing.title === undefined ? thing.words : thing.name, facts, deeds: [...common(thing, staged, show.title), ...(facts.deeds ?? [])] });
  }, [open, thing, lines, staged, show]);

  return (
    <Sheet label={more} open={open && paper !== null} onClose={() => room.sheet(null)} className="room-facts">
      {paper && (
        <>
          <h2>{paper.title}</h2>
          {paper.facts.rows.length > 0 && (
            <dl>
              {paper.facts.rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {paper.facts.notes.map(({ title, text }) => (
            <section key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </section>
          ))}
          {paper.deeds.length > 0 && <Deeds key={paper.title} deeds={paper.deeds} />}
        </>
      )}
    </Sheet>
  );
}
