import { useEffect, useRef, useState } from 'react';
import { useCopy } from '../../hooks/useCopy';
import { feel } from '../../room/feel';
import { room } from '../../room/room';
import type { Bill, Thing } from '../../room/thing';
import { Icon } from './icons';
import { Sheet } from './Sheet';
import { useScreen } from './useRoom';
import { wait } from './wait';

/** 買う紙。物の絵、値段、届く日、押す所が1つ。 */
export function PaySheet() {
  const { thing, sheet, staged } = useScreen();
  const { close } = useCopy().room;
  const picture = useRef<HTMLCanvasElement>(null);
  const [bought, setBought] = useState(false);
  // 閉じる動きの間も、開いた時の中身を見せておく
  const [paper, setPaper] = useState<{ thing: Thing; bill: Bill } | null>(null);
  const open = sheet === 'pay';

  useEffect(() => {
    const bill = open ? thing?.host.bill?.(thing) : undefined;
    if (!thing || !bill) return;
    setBought(false);
    setPaper({ thing, bill });
  }, [open, thing]);

  useEffect(() => {
    if (open && paper && picture.current) void room.theatre?.portrait(paper.thing, picture.current);
  }, [open, paper, staged]);

  const buy = async () => {
    if (!paper || bought) return;
    setBought(true);
    feel('done');
    await wait(850);
    room.sheet(null);
    await wait(260);
    paper.bill.buy();
  };

  return (
    <Sheet label={paper?.bill.key ?? close} open={open && paper !== null} onClose={() => !bought && room.sheet(null)} className="room-pay">
      {paper && (
        <>
          <canvas ref={picture} aria-hidden="true" />
          <h2>{paper.thing.words}</h2>
          <p className="room-price">{paper.bill.price}</p>
          <p className="room-when">{paper.bill.when}</p>
          {paper.bill.rows && (
            <dl>
              {paper.bill.rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          <button type="button" className="room-key" aria-label={bought ? paper.bill.done : undefined} onClick={() => void buy()}>
            {bought ? <Icon name="done" /> : paper.bill.key}
          </button>
          <small>{paper.bill.note}</small>
        </>
      )}
    </Sheet>
  );
}
