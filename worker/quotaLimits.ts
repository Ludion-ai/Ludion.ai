// 回数の上限の数（worker/quota.ts）。

/**
 * 新しい人を作る上限。IP の鍵ごとの数が先に効く。
 * 全体は、ひとりで使い切れない大きさ（前は1時間 200）。人を作るには GitHub か Google かパスキーが要る。
 */
export const SIGNUP_LIMITS = {
  perKeyDay: 5,
  allHour: 1000,
} as const;

/**
 * 欲しい物の欄（worker/want.ts）。1分の窓は束縛 LIMIT_WANT（60秒に5回）。
 * IP の鍵ごとの1日の数が先に効く。全体の1日の数は、ひとりでは使い切れない大きさで、D1 が埋まるのを止める。
 */
export const WANT_LIMITS = {
  perKeyDay: 20,
  allDay: 2000,
} as const;

/** 全体の数が、上限のこの割合に届いたら記録に残す（worker/quota.ts の takeQuota）。 */
export const NEAR_LIMIT_RATIO = 0.8;
