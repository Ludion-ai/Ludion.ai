// 見本：これからのアカウント。プラン、届け先、支払い、売れた物。運営にだけ読ませる。何も入れられず、どこにも送らない。日本語だけ。

import type { ReactNode } from 'react';
import { room } from '../room/room';
import { openedSample } from './index';

/** 5 時間の区切りの、次の時刻 */
const nextReset = (): string => {
  const time = new Date();
  time.setMinutes(0, 0, 0);
  time.setHours(time.getHours() + 3);
  return `${time.getHours()}:00`;
};

function Plan() {
  return (
    <>
      <div className="room-meter" role="img" aria-label="のこり 70 パーセント">
        <i style={{ width: '70%' }} />
      </div>
      <p className="room-lead">あと 70 %</p>
      <p>5 時間ごとに、話せる量が戻ります。次は {nextReset()} です。</p>
      <dl>
        <div>
          <dt>無料</dt>
          <dd>今のプラン</dd>
        </div>
        <div>
          <dt>上のプラン</dt>
          <dd>もっと賢い AI が、長く考えます</dd>
        </div>
        <div>
          <dt>値段</dt>
          <dd>まだ決めていません</dd>
        </div>
      </dl>
    </>
  );
}

function Address() {
  return (
    <>
      <div className="room-label">
        <small>お届け先</small>
        <p>〒000-0000</p>
        <p>見本県 見本市 見本 1-2-3</p>
        <b>見本 太郎 様</b>
      </div>
      <p>買う時は、ここに届きます。今は見本なので、住所は入れられません。</p>
    </>
  );
}

function Card() {
  return (
    <>
      <div className="room-card">
        <b>見本カード</b>
        <span>•••• 0000</span>
      </div>
      <p>買うボタンを押した時だけ、ここから払います。今は見本なので、カードは入れられません。</p>
    </>
  );
}

function Sales() {
  const posts = openedSample()?.posted ?? [];
  if (posts.length === 0) {
    return (
      <>
        <p className="room-lead">まだ、ありません。</p>
        <p>手元にある物を「見つける」に出すと、ほかの人が買えるようになります。</p>
      </>
    );
  }
  return (
    <>
      <dl>
        {posts.map(({ path, name, sold }) => (
          <div key={path}>
            <dt>{name}</dt>
            <dd>{sold} 個</dd>
          </div>
        ))}
        <div>
          <dt>あなたの取り分</dt>
          <dd>まだ決めていません</dd>
        </div>
      </dl>
      <button type="button" className="room-key" data-quiet="" onClick={() => room.navigate('/made')}>
        見つけるで見る
      </button>
    </>
  );
}

export interface FuturePart {
  key: string;
  label: string;
  value: () => string;
  body: () => ReactNode;
}

export const FUTURE: readonly FuturePart[] = [
  { key: 'plan', label: 'プラン', value: () => '無料', body: () => <Plan /> },
  { key: 'address', label: '届け先', value: () => '見本市', body: () => <Address /> },
  { key: 'card', label: '支払い', value: () => '•••• 0000', body: () => <Card /> },
  { key: 'sales', label: '売れた物', value: () => `${openedSample()?.sold ?? 0} 個`, body: () => <Sales /> },
];
