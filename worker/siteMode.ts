// サイトの形と、道の門番。wrangler.jsonc の vars.SITE_MODE で決まる。
// - "soon"（既定）：準備中。運営（users.is_operator）のほかには、準備中のページと欲しい物の欄だけを出す
// - "live"：全員に出す
// 値がない、または知らない値のときは "soon" にする（閉じる側に倒す）。
//
// 通すのは、下の一覧にある道だけ。ほかの画面は / へ移し、ほかの API は 503 を返す。
// この中で Worker の束縛を使わない（テストがそのまま読むため）。運営かどうかは siteView.ts が確かめる。

import { localeOfPath, localizedPath, pathWithoutLocale } from '../src/i18n';

export type SiteMode = 'soon' | 'live';

export const siteModeOf = (env: { SITE_MODE?: string }): SiteMode => (env.SITE_MODE === 'live' ? 'live' : 'soon');

/** 新しい人の登録を止めているか。止めるのは準備中だけ。 */
export const signupClosed = (env: { SITE_MODE?: string }): boolean => siteModeOf(env) === 'soon';

/** 503 の本文。 */
export const PREPARING = { error: 'site_preparing', message: 'Ludion is in preparation for launch. This is not currently available.' } as const;

export const LLMS_TXT = `# Ludion

> Ludion is a service in which AI designs an electronic device exclusively for each customer, and the device is produced from a single unit and delivered. It is currently in preparation for launch.

The UI works, the API (/api/v1), and the MCP server (/mcp) are not currently available. They respond with 503.
`;

/**
 * 道の扱い。
 * - pass：通す
 * - inside：中の画面（作る、わたしの物、見つける、部屋）。"live" では全員に、"soon" では運営にだけ通す。ほかの人は / へ移す
 * - static：静的なファイルならそのまま返し、なければ / へ移す
 * - unavailable：503
 */
export type Verdict = 'pass' | 'inside' | 'static' | 'unavailable';

/** いつも出す画面（言語のない道）。運営の画面は、道の中で運営かを確かめる。 */
const PAGES = new Set(['/', '/privacy', '/about', '/terms', '/login', '/account', '/account/delete', '/admin', '/admin/wants', '/admin/products']);

/** 中の画面（言語のない道）。 */
const INSIDE_PAGES = /^\/(?:home|welcome|make|products(?:\/[a-z0-9-]{1,60})?|requests(?:\/[0-9a-f]{32})?|made(?:\/[a-z0-9-]{1,40})?)$/;

/** 前のサイトで機械が読んでいた口（作品のデータ、MCP）。もうないので、HTML ではなく 503 の JSON を返す。 */
const OLD_DATA = [/^\/mcp(?:\/|$)/, /^\/oauth(?!\/authorize$)(?:\/|$)/, /^\/(?:w|draft-thumb)\//, /^\/\.well-known\/oauth-/, /^(?:\/en)?\/p\/(?:[^/]+\.json|[^/]+\/(?:code|raw\/[^/]+|file\/[^/]+\/[^/]+))$/];

const isUnder = (path: string, parent: string) => path === parent || path.startsWith(`${parent}/`);

function isOpenApi(method: string, path: string): boolean {
  const read = method === 'GET' || method === 'HEAD';
  if (path === '/api/me') return read;
  if (path === '/api/want') return method === 'POST';
  if (isUnder(path, '/api/account')) return true;
  // 運営だけの口（review.ts が確かめる）
  if (path === '/api/review/wants' || path === '/api/review/wants.csv' || path === '/api/review/examples.js') return read;
  if (/^\/api\/review\/things\/[a-z0-9-]{1,60}\.(?:shape|inside)$/.test(path)) return read;
  if (/^\/api\/review\/wants\/[0-9a-f]{32}\/(?:status|reply)$/.test(path)) return method === 'POST';
  return path === '/api/review/products';
}

/** 新しい登録の道。"live" のときだけ通す。 */
function isSignup(read: boolean, path: string): boolean {
  return isUnder(path, '/auth/signup') || (read && (path === '/api/signup/handle-check' || pathWithoutLocale(path) === '/signup'));
}

export function verdictOf(method: string, pathname: string, mode: SiteMode = 'soon'): Verdict {
  const read = method === 'GET' || method === 'HEAD';
  if (mode === 'live' && isSignup(read, pathname)) return 'pass';
  if (isUnder(pathname, '/api')) return isOpenApi(method, pathname) ? 'pass' : 'unavailable';
  // ログインの道。新しい人を作る所は、それぞれの道の中で止める
  if (pathname.startsWith('/auth/')) return isUnder(pathname, '/auth/signup') ? 'unavailable' : 'pass';
  if (!read) return 'unavailable';
  if (pathname.startsWith('/files/creators/')) return 'pass';
  if (OLD_DATA.some((pattern) => pattern.test(pathname))) return 'unavailable';
  // 言語のない道。'/en/' は '/en' へ送り直す道に渡す
  if (pathname === '/sitemap.xml' || pathname === '/llms.txt' || pathname === '/en/') return 'pass';
  const path = pathWithoutLocale(pathname);
  if (PAGES.has(path)) return 'pass';
  return INSIDE_PAGES.test(path) ? 'inside' : 'static';
}

/** その言語の / 。 */
export const homeOf = (pathname: string): string => localizedPath(localeOfPath(pathname), '/');
