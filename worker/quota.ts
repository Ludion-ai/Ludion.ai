// 回数の上限。1時間と1日を D1 で数える。1分の窓は束縛（rateLimit.ts）。
// 数は quotaLimits.ts に置く。

import type { Env } from './env';
import { limitKey } from './limitKey';
import { logError } from './log';
import { NEAR_LIMIT_RATIO, SIGNUP_LIMITS, WANT_LIMITS } from './quotaLimits';
import { LOOPBACK } from './rateLimit';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** 1回に消す、切れた行の上限。行は数えるたびにしか増えないので、これで溜まらない。 */
const EXPIRED_BATCH = 50;

const dayBucket = (now: number) => new Date(now).toISOString().slice(0, 10);
const hourBucket = (now: number) => new Date(now).toISOString().slice(0, 13);

/**
 * 1つ数える。上限に達していれば数えずに false。1つの文なので、同時に来ても上限を超えない。
 * 全体の数（鍵が「:*」で終わる）は、上限の 8 割と上限に届いたときに1回ずつ記録に残す（運営が気づけるように）。記録には数の名前だけを出す。
 */
export async function takeQuota(db: D1Database, key: string, bucket: string, limit: number, expiresAt: number): Promise<boolean> {
  const row = await db
    .prepare(
      `INSERT INTO quotas (key, bucket, n, expires_at) VALUES (?1, ?2, 1, ?4)
       ON CONFLICT (key, bucket) DO UPDATE SET n = n + 1 WHERE n < ?3
       RETURNING n`,
    )
    .bind(key, bucket, limit, expiresAt)
    .first<{ n: number }>();
  if (!row) return false;
  if (key.endsWith(':*')) {
    const name = key.slice(0, -2);
    if (row.n === limit) logError('quota_full', { quota: name });
    else if (row.n === Math.ceil(limit * NEAR_LIMIT_RATIO)) logError('quota_near_limit', { quota: name });
  }
  return true;
}

/** 切れた行を少し消す。 */
export async function sweepQuotas(db: D1Database, now = Date.now()): Promise<void> {
  await db.prepare('DELETE FROM quotas WHERE rowid IN (SELECT rowid FROM quotas WHERE expires_at <= ? LIMIT ?)').bind(now, EXPIRED_BATCH).run();
}

/**
 * 新しい人を作ってよいか。IP はその場で HMAC にして数え、生の IP は置かない。
 * rateLimit.ts と同じく、手元のサーバーが自分で付ける値は数えない。秘密の値がなければ数えない（生の IP で代わりに数えない）。
 * 失敗したときは通す。数の守りのせいでログインを止めない。
 */
export async function takeSignupQuota(env: Pick<Env, 'DB' | 'RATE_KEY_SECRET'>, ip: string | undefined, now = Date.now()): Promise<boolean> {
  if (!ip || LOOPBACK.has(ip) || !env.RATE_KEY_SECRET) return true;
  try {
    await sweepQuotas(env.DB, now);
    const key = await limitKey(ip, env.RATE_KEY_SECRET, new Date(now));
    if (!(await takeQuota(env.DB, `signup:${key.slice(0, 32)}`, dayBucket(now), SIGNUP_LIMITS.perKeyDay, now + 2 * DAY_MS))) return false;
    return await takeQuota(env.DB, 'signup:*', hourBucket(now), SIGNUP_LIMITS.allHour, now + 2 * HOUR_MS);
  } catch {
    return true;
  }
}

/** 数える相手の、IP の鍵（limitKey の頭の32文字）。数えない相手（手元のサーバー、IP がない、秘密の値がない）は null。 */
async function subjectKey(env: Pick<Env, 'RATE_KEY_SECRET'>, ip: string | undefined, now: number): Promise<string | null> {
  if (!ip || LOOPBACK.has(ip) || !env.RATE_KEY_SECRET) return null;
  return (await limitKey(ip, env.RATE_KEY_SECRET, new Date(now))).slice(0, 32);
}

/**
 * 欲しい物を1つ受けてよいか（worker/want.ts）。IP の鍵ごとの1日の数が先で、IP の上限に当たれば全体を減らさない。
 * IP はその場で HMAC にして数え、生の IP は置かない。数えるのは数だけで、欲しい物の行には鍵を付けない。
 * 数えない相手（手元のサーバー、IP がない、秘密の値がない）は、全体の数だけで止める。
 */
export async function takeWantQuota(env: Pick<Env, 'DB' | 'RATE_KEY_SECRET'>, ip: string | undefined, now = Date.now()): Promise<boolean> {
  const bucket = dayBucket(now);
  const expires = now + 2 * DAY_MS;
  await sweepQuotas(env.DB, now);
  const key = await subjectKey(env, ip, now);
  if (key && !(await takeQuota(env.DB, `want:${key}`, bucket, WANT_LIMITS.perKeyDay, expires))) return false;
  return takeQuota(env.DB, 'want:*', bucket, WANT_LIMITS.allDay, expires);
}
