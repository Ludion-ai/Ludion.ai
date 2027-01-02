import { useEffect, useState } from 'react';
import { useCopy } from '../../hooks/useCopy';
import { feel } from '../../room/feel';
import { POSTER, poster } from '../../room/poster';
import { room } from '../../room/room';
import type { Thing } from '../../room/thing';
import { Icon } from './icons';
import { Sheet } from './Sheet';
import { useScreen } from './useRoom';
import { wait } from './wait';

/** 物の絵の細かさ（px）。紙の幅と同じ */
const PIXELS = POSTER.width;

interface Picture {
  name: string;
  url: string;
  file: File;
}

/** 今の向きと、ひらき方と、明かりのまま、1枚の絵にする */
async function take(thing: Thing, note: string): Promise<Picture> {
  const canvas = document.createElement('canvas');
  if (!room.theatre) throw new Error('立体を出していない');
  await room.theatre.shoot(thing, canvas, PIXELS);
  const look = getComputedStyle(document.querySelector('.room') ?? document.body);
  const blob = await poster(
    canvas,
    { name: thing.name, line: thing.line ?? '', note },
    { font: look.fontFamily, paper: document.documentElement.hasAttribute('data-night') ? '#000' : '#fff', ink: look.getPropertyValue('--ink'), quiet: look.getPropertyValue('--ink-2') },
  );
  const file = new File([blob], `${thing.name.replace(/[\\/:*?"<>|]/g, '').slice(0, 60)}.png`, { type: blob.type });
  return { name: thing.name, url: URL.createObjectURL(blob), file };
}

/** 端末の「共有」で送れるか。マウスの端末では、手元に残す方が早い */
const canSend = (file: File): boolean => window.matchMedia('(pointer: coarse)').matches && (navigator.canShare?.({ files: [file] }) ?? false);

/** 人に見せる紙：物の絵を1枚。スマホでは端末の共有で送り、PC では保存する。 */
export function ShowSheet() {
  const { thing, sheet } = useScreen();
  const { show } = useCopy().room;
  const open = sheet === 'show';
  const [picture, setPicture] = useState<Picture | 'failed' | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!open || !thing) return;
    let gone = false;
    setPicture(null);
    setDone(false);
    take(thing, thing.sample ? show.sample : show.note).then(
      (made) => (gone ? URL.revokeObjectURL(made.url) : setPicture(made)),
      () => !gone && setPicture('failed'),
    );
    return () => {
      gone = true;
    };
  }, [open, thing, show]);

  const made = picture === 'failed' ? null : picture;
  // 紙が閉じきるまで絵を残し、次の絵に替わる時に手放す
  useEffect(() => () => void (made && URL.revokeObjectURL(made.url)), [made]);

  const sends = made !== null && canSend(made.file);
  const finish = async () => {
    setDone(true);
    feel('done');
    await wait(850);
    room.sheet(null);
  };
  const give = async () => {
    if (!made || done) return;
    if (sends) {
      // やめた時は、そのまま
      const sent = await navigator.share({ files: [made.file] }).then(
        () => true,
        () => false,
      );
      if (sent) room.sheet(null);
      return;
    }
    const link = document.createElement('a');
    link.href = made.url;
    link.download = made.file.name;
    link.click();
    await finish();
  };

  return (
    <Sheet label={show.title} open={open} onClose={() => room.sheet(null)} className="room-pay room-show">
      <div className="room-poster" aria-busy={picture === null}>
        {made && <img src={made.url} alt={show.picture(made.name)} />}
        {picture === 'failed' && <p role="alert">{show.failed}</p>}
      </div>
      <button type="button" className="room-key" aria-label={done ? show.done : undefined} disabled={!made} onClick={() => void give()}>
        {done ? <Icon name="done" /> : sends ? show.send : show.save}
      </button>
    </Sheet>
  );
}
