import { useEffect, useState } from 'react';
import { useCopy } from '../../hooks/useCopy';
import type { Thing } from '../../room/thing';

/** 机の上に置いた箱。Safari が AR で開くのは、中身が img だけのリンクなので、印を絵にする */
const ICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.8 17 5.4v5.4L12 13.4 7 10.8V5.4zM7.2 5.5 12 8l4.8-2.5M12 8v5.2M6.4 14.2 2.8 16 12 20.8 21.2 16l-3.6-1.8"/></svg>',
)}`;

/** この端末が、AR を開けるか（iPhone と iPad） */
export function opensAr(): boolean {
  try {
    return document.createElement('a').relList.supports('ar');
  } catch {
    return false;
  }
}

/** カメラに映した自分の部屋に、実物の大きさで置いて見る。ファイルは、この端末の中で作る */
export function AtHome({ thing }: { thing: Thing }) {
  const text = useCopy().room.place;
  const [file, setFile] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    let url = '';
    import('../../room/stage/statue')
      .then(({ usdzOf }) => usdzOf(thing))
      .then((made) => {
        if (gone) return;
        url = URL.createObjectURL(made);
        setFile(url);
      })
      .catch((error: unknown) => console.error('AR の形を作れない', error));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [thing]);

  if (!file) return null;
  return (
    // 大きさは変えさせない。実物の大きさで見るための物なので
    <a rel="ar" href={`${file}#allowsContentScaling=0`} download="ludion.usdz" className="room-round room-at-home">
      <img src={ICON} alt={text.atHome} width={24} height={24} />
    </a>
  );
}
