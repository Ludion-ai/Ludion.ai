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
      <div className="room-meter" role="img" aria-label="残量 70 パーセント">
        <i style={{ width: '70%' }} />
      </div>
      <p className="room-lead">残量 70 %</p>
      <p>利用量は 5 時間ごとにリセットされます。次回は {nextReset()} です。</p>
      <dl>
        <div>
          <dt>無料</dt>
          <dd>現在のプラン</dd>
        </div>
        <div>
          <dt>上位プラン</dt>
          <dd>より高性能な AI が、より長い時間をかけて検討します</dd>
        </div>
        <div>
          <dt>価格</dt>
          <dd>未定</dd>
        </div>
      </dl>
    </>
  );
}

function Address() {
  return (
    <>
      <div className="room-label">
        <small>配送先</small>
        <p>〒000-0000</p>
        <p>見本県 見本市 見本 1-2-3</p>
        <b>見本 太郎 様</b>
      </div>
      <p>購入した製品の配送先です。現在は見本のため、住所は入力できません。</p>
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
      <p>購入を確定した場合にのみ、このカードで決済します。現在は見本のため、カード情報は入力できません。</p>
    </>
  );
}

function Sales() {
  const posts = openedSample()?.posted ?? [];
  if (posts.length === 0) {
    return (
      <>
        <p className="room-lead">販売実績はありません。</p>
        <p>所有製品を出品すると、他の利用者が購入できるようになります。</p>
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
          <dt>収益の配分</dt>
          <dd>未定</dd>
        </div>
      </dl>
      <button type="button" className="room-key" data-quiet="" onClick={() => room.navigate('/made')}>
        製品一覧で表示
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
  { key: 'address', label: '配送先', value: () => '見本市', body: () => <Address /> },
  { key: 'card', label: '支払方法', value: () => '•••• 0000', body: () => <Card /> },
  { key: 'sales', label: '販売実績', value: () => `${openedSample()?.sold ?? 0} 個`, body: () => <Sales /> },
];
