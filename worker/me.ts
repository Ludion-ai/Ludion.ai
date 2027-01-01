// ログインしているか（GET /api/me）。HTML は人によって変えないので、ログインした人の名前と絵は、読み込みの後にここから足す。

import { Hono } from 'hono';
import type { Env } from './env';
import { getSessionUser } from './session';

export const me = new Hono<{ Bindings: Env }>();

me.get('/me', async (c) => {
  const user = await getSessionUser(c);
  return c.json({ user: user && { handle: user.handle, display_name: user.display_name, avatar_url: user.avatar_url, operator: user.isOperator } });
});
