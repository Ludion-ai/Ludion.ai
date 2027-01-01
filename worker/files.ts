// 作者のアバター。R2 のキーは creators/<作者の id>/avatar-<ハッシュ>.webp で、D1 の avatar_url と同じ。
// R2 には前のサイトの作品と下書きも残っているので、任意のキーは返さない。返すのはこの形だけ。キャッシュの指示は cachePolicy.ts。

import { Hono } from 'hono';
import { AVATAR_FILE } from './cachePolicy';
import type { Env } from './env';

export const files = new Hono<{ Bindings: Env }>();

files.get(`/files/creators/:creator/:file{${AVATAR_FILE}}`, async (c) => {
  const { creator, file } = c.req.param();
  const object = await c.env.PARTS.get(`creators/${creator}/${file}`);
  if (!object) return c.json({ error: 'not_found' }, 404);
  return new Response(object.body, { headers: { 'Content-Type': 'image/webp', 'Content-Length': String(object.size), ETag: object.httpEtag } });
});
