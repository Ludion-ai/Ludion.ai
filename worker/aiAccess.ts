// 前のサイトで AI につないだ人の、鍵（ai_keys）とつながり（oauth_grants）。
// 使う口はもうないので、本人が見て、消すことだけができる。D1 にあるのはハッシュだけで、生の値は持たない。

export interface AiAccess {
  id: string;
  name: string;
  created_at: number;
  last_used_at: number | null;
}

/** 本人の、消していない鍵。新しい順。 */
export async function listAiKeys(db: D1Database, userId: string): Promise<AiAccess[]> {
  const { results } = await db
    .prepare('SELECT id, name, created_at, last_used_at FROM ai_keys WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, rowid DESC')
    .bind(userId)
    .all<AiAccess>();
  return results;
}

/** 鍵を消す。本人の、消していない鍵だけ。 */
export async function deleteAiKey(db: D1Database, userId: string, id: string, now = Date.now()): Promise<boolean> {
  const result = await db.prepare('UPDATE ai_keys SET deleted_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL').bind(now, id, userId).run();
  return result.meta.changes > 0;
}

/** 本人のつながり。新しい順。切れたものは出さない。 */
export async function listGrants(db: D1Database, userId: string, now = Date.now()): Promise<AiAccess[]> {
  const { results } = await db
    .prepare('SELECT id, client_name AS name, created_at, last_used_at FROM oauth_grants WHERE user_id = ? AND refresh_expires_at > ? ORDER BY created_at DESC, rowid DESC')
    .bind(userId, now)
    .all<AiAccess>();
  return results;
}

/** つながりを切る。行ごと消す。 */
export async function revokeGrant(db: D1Database, userId: string, id: string): Promise<boolean> {
  const result = await db.prepare('DELETE FROM oauth_grants WHERE id = ? AND user_id = ?').bind(id, userId).run();
  return result.meta.changes > 0;
}
