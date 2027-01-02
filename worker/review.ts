// 運営の口：欲しい物の一覧、棚の商品、まだ公開していない例。ほかの人には、道があることも見せない（404）。

import { Hono, type Context } from 'hono';
import type { Env } from './env';
import { isSameOrigin } from './origin';
import { getSessionUser, type SessionUser } from './session';
import { productAdmin } from './products';
import { listWants, setWantReply, setWantStatus } from './want';
import { WANT_CSV_MAX, WANT_PAGE, isWantStatus, parseReply, wantsCsv } from './wantRules';

type ReviewEnv = { Bindings: Env; Variables: { user: SessionUser } };
type ReviewContext = Context<ReviewEnv>;

const MAX_JSON_BYTES = 4 * 1024;

export const review = new Hono<ReviewEnv>();

review.use('*', async (c, next) => {
  const user = await getSessionUser(c);
  if (!user?.isOperator) return c.json({ error: 'not_found' }, 404);
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && !isSameOrigin(c)) return c.json({ error: 'forbidden_origin' }, 403);
  c.set('user', user);
  await next();
});

async function readJson(c: ReviewContext): Promise<Record<string, unknown> | null> {
  if (Number(c.req.header('Content-Length') ?? '0') > MAX_JSON_BYTES) return null;
  const body = (await c.req.json().catch(() => null)) as unknown;
  return body !== null && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

/** 欲しい物の一覧。新しい順。運営だけ（上の確かめ）。 */
review.get('/wants', async (c) => {
  const offset = Math.max(0, Math.floor(Number(c.req.query('offset') ?? '0')) || 0);
  return c.json(await listWants(c.env.DB, WANT_PAGE, offset));
});

/** 欲しい物の進み具合を変える。本人のハブに、そのまま出る。 */
review.post('/wants/:id/status', async (c) => {
  const id = c.req.param('id');
  const status = (await readJson(c))?.status;
  if (!/^[0-9a-f]{32}$/.test(id) || !isWantStatus(status)) return c.json({ error: 'bad_request' }, 400);
  if (!(await setWantStatus(c.env.DB, id, status))) return c.json({ error: 'not_found' }, 404);
  return c.json({ ok: true, status });
});

/**
 * 欲しい物に、運営が返事を書く。本人の「頼んだ物」のページにだけ出る。空を送ると消える。
 * アカウントに結んでいない物には書けない（出す先がない）。だれの物かは、運営にも返さない。
 */
review.post('/wants/:id/reply', async (c) => {
  const id = c.req.param('id');
  const parsed = parseReply((await readJson(c))?.reply);
  if (!/^[0-9a-f]{32}$/.test(id) || !parsed) return c.json({ error: 'bad_request' }, 400);
  const answer = await setWantReply(c.env.DB, id, parsed.reply);
  if (answer === 'missing') return c.json({ error: 'not_found' }, 404);
  if (answer === 'unlinked') return c.json({ error: 'not_linked' }, 409);
  return c.json({ ok: true, reply: parsed.reply });
});

/** 欲しい物の CSV。落とすファイルとして返す。キャッシュしない（cachePolicy.ts に書かない）。 */
review.get('/wants.csv', async (c) => {
  const { wants } = await listWants(c.env.DB, WANT_CSV_MAX, 0);
  return c.body(wantsCsv(wants), 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="ludion-wants-${new Date().toISOString().slice(0, 10)}.csv"`,
  });
});

/**
 * まだ公開していない物の例（src/examples/more.ts）。このリポジトリには置かず、R2 に手で置く。
 * 置いてなければ、空の module を返す（公開している例だけで動く）。
 */
review.get('/examples.js', async (c) => {
  const object = await c.env.PARTS.get('inside/examples.js');
  return c.body(object ? object.body : 'export default null;\n', 200, { 'Content-Type': 'text/javascript; charset=utf-8' });
});

/** その例の、立体の形（.shape）と、中の回路とプログラム（.inside）。同じ置き場に、手で置く。通す名前の形は、siteMode.ts が決める。 */
review.get('/things/:file', async (c) => {
  const object = await c.env.PARTS.get(`inside/things/${c.req.param('file')}`);
  if (!object) return c.json({ error: 'not_found' }, 404);
  return c.body(object.body, 200, { 'Content-Type': 'application/octet-stream' });
});

// 商品の棚の出し入れ（worker/products.ts）。運営だけ（上の確かめ）
review.route('/products', productAdmin);
