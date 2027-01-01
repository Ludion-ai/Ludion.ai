import type { Context } from 'hono';

/** 状態を変える POST は、Origin が自分のサイトのときだけ受ける。ない場合も、null も断る。 */
export const isSameOrigin = (c: Context): boolean => c.req.header('Origin') === new URL(c.req.url).origin;
