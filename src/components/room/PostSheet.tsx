import { useEffect, useId, useRef, useState } from 'react';
import { useCopy } from '../../hooks/useCopy';
import { feel } from '../../room/feel';
import { room } from '../../room/room';
import type { Offer, Thing } from '../../room/thing';
import { Icon } from './icons';
import { Sheet } from './Sheet';
import { useScreen } from './useRoom';
import { wait } from './wait';

/** 見つけるに出す紙。買う人に見える形のまま、名前と1行を、その場で直す。 */
export function PostSheet() {
  const { thing, sheet, staged } = useScreen();
  const { close } = useCopy().room;
  const id = useId();
  const picture = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);
  const [paper, setPaper] = useState<{ thing: Thing; offer: Offer } | null>(null);
  const [name, setName] = useState('');
  const [line, setLine] = useState('');
  const open = sheet === 'post';

  useEffect(() => {
    const offer = open ? thing?.host.offer?.(thing) : undefined;
    if (!thing || !offer) return;
    setDone(false);
    setName(offer.name.value);
    setLine(offer.line.value);
    setPaper({ thing, offer });
  }, [open, thing]);

  useEffect(() => {
    if (open && paper && picture.current) void room.theatre?.portrait(paper.thing, picture.current);
  }, [open, paper, staged]);

  const post = async () => {
    if (!paper || done || !name.trim()) return;
    setDone(true);
    feel('done');
    await wait(850);
    room.sheet(null);
    await wait(260);
    paper.offer.post(name.trim(), line.trim());
  };

  return (
    <Sheet label={paper?.offer.title ?? close} open={open && paper !== null} onClose={() => !done && room.sheet(null)} className="room-pay room-post">
      {paper && (
        <form
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            void post();
          }}
        >
          <canvas ref={picture} aria-hidden="true" />
          <input id={`${id}-name`} type="text" aria-label={paper.offer.name.label} value={name} maxLength={30} enterKeyHint="next" onChange={(event) => setName(event.target.value)} />
          <input id={`${id}-line`} type="text" aria-label={paper.offer.line.label} value={line} maxLength={60} enterKeyHint="done" onChange={(event) => setLine(event.target.value)} />
          <p className="room-price">{paper.offer.price}</p>
          <p className="room-when">{paper.offer.share}</p>
          <button type="submit" className="room-key" aria-label={done ? paper.offer.done : undefined} disabled={!name.trim()}>
            {done ? <Icon name="done" /> : paper.offer.key}
          </button>
          <small>{paper.offer.note}</small>
        </form>
      )}
    </Sheet>
  );
}
