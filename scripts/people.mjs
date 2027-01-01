// テストのサーバーに前からいる人。準備中は新しい登録が止まるので、サーバーを立てる前に入れておく。実在の人の情報は入れない。
import { createHash } from 'node:crypto';

/** 偽の GitHub が返す id。login から決まる。 */
export const fakeGitHubId = (login) => createHash('sha256').update(login).digest().readUInt32BE(0);

/** 偽の GitHub の login と、Ludion の handle。 */
export const PEOPLE = {
  member: { login: 'soon-member', handle: 'soon_member', operator: false },
  leaver: { login: 'soon-leaver', handle: 'soon_leaver', operator: false },
  pageLeaver: { login: 'soon-page-leaver', handle: 'soon_page_leaver', operator: false },
  operator: { login: 'soon-operator', handle: 'soon_operator', operator: true },
};

const CREATED_AT = 1_762_000_000_000;

/** 前のサイトの作者。人に結ばれていない名前は、だれも取れない。 */
const AUTHOR = `INSERT INTO creators (id, handle, name, kind, created_at) VALUES ('old-author', 'seed_a', 'Seed A', 'label', ${CREATED_AT});`;

export const peopleSql = () =>
  AUTHOR +
  Object.values(PEOPLE)
    .map(({ login, handle, operator }) => {
      const id = `soon-user-${handle}`;
      return (
        `INSERT INTO users (id, handle, display_name, avatar_url, created_at, is_operator) VALUES ('${id}', '${handle}', NULL, NULL, ${CREATED_AT}, ${operator ? 1 : 0});` +
        `INSERT INTO identities (user_id, provider, subject, label, avatar_url, created_at, last_used_at) VALUES ('${id}', 'github', '${fakeGitHubId(login)}', '${login}', NULL, ${CREATED_AT}, ${CREATED_AT});`
      );
    })
    .join('');
