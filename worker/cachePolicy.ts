// キャッシュの許可リスト。ここに書いた道だけをキャッシュする。ほかはすべて private, no-store。
//
// Workers Cache は Worker の前に立つので、当たれば Worker は動かない。キーは道と URL の値だけで、cookie もホストも入らない
// （https://developers.cloudflare.com/workers/cache/cache-keys/）。だから、人によって変わる応答をここに足してはいけない。
//
// この中で Node の API も、Worker の束縛も使わない（テストがそのまま読むため）。

export const DEFAULT_CACHE_CONTROL = 'private, no-store';
/** 共有のキャッシュに60秒。ブラウザには残さない。 */
export const PAGE_CACHE_CONTROL = 'public, max-age=0, s-maxage=60';
/** 道にハッシュが入り、変わったら別の URL になるもの。 */
export const LONG_CACHE_CONTROL = 'public, max-age=31536000, immutable';

export const AVATAR_FILE = 'avatar-[0-9a-f]{12}\\.webp';

/**
 * キャッシュの道で残す URL の値。キーは道と URL の値なので、知らない値を付けた要求はキャッシュに当たらない。
 * ここにない値を付けた要求は、その値を外した URL へ送り直す（canonicalCacheUrl）。UTM は、どこから来たかを見るために残す（src/lib/analytics.ts）。
 */
const PAGE_PARAMS: readonly string[] = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];

interface CacheRule {
  path: RegExp;
  cacheControl: string;
  /** index.html（知らない道への 200）を混ぜない */
  notHtml?: boolean;
  /** 残す URL の値。なければ、どの値も外す */
  params?: readonly string[];
}

export const CACHE_RULES: CacheRule[] = [
  // 文を変えるのはデプロイのときだけで、Worker の版が変わればキャッシュも変わる
  { path: /^(?:\/en)?\/(?:privacy|about|terms)$/, cacheControl: PAGE_CACHE_CONTROL, params: PAGE_PARAMS },
  { path: /^\/sitemap\.xml$/, cacheControl: PAGE_CACHE_CONTROL },
  { path: new RegExp(`^/files/creators/[^/]+/${AVATAR_FILE}$`), cacheControl: LONG_CACHE_CONTROL },
  // Vite がハッシュを付けて置くファイル（ビルドの結果はこの下だけ）
  { path: /^\/assets\/[^/]+$/, cacheControl: LONG_CACHE_CONTROL, notHtml: true },
];

/**
 * 応答にキャッシュの指示を付ける。許可リストの道の GET と HEAD の 200 だけを許し、ほかはすべて private, no-store にする。
 * Set-Cookie を含む応答は、どの道でも許さない。アセットの応答の頭は書き換えられないので、作り直す。
 */
export function applyCachePolicy(response: Response, method: string, pathname: string): Response {
  const copy = new Response(response.body, response);
  copy.headers.set('Cache-Control', DEFAULT_CACHE_CONTROL);
  if ((method !== 'GET' && method !== 'HEAD') || response.status !== 200 || response.headers.has('Set-Cookie')) return copy;
  // 道が自分で no-store を付けた応答は、許可リストの道でも残さない
  if (response.headers.get('Cache-Control')?.includes('no-store')) return copy;
  const rule = CACHE_RULES.find((one) => one.path.test(pathname));
  if (rule && !(rule.notHtml && response.headers.get('Content-Type')?.includes('text/html'))) copy.headers.set('Cache-Control', rule.cacheControl);
  return copy;
}

/**
 * キャッシュの道の GET と HEAD で、残さない URL の値（知らない値、2つ目の同じ名前）が付いていれば、それを外した道と値を返す。
 * 外すものがなければ null。値の順は変えない（ふつうのリンクを送り直さないため）。
 */
export function canonicalCacheUrl(method: string, url: URL): string | null {
  if ((method !== 'GET' && method !== 'HEAD') || url.search === '') return null;
  const rule = CACHE_RULES.find((one) => one.path.test(url.pathname));
  if (!rule) return null;
  const allowed = new Set(rule.params ?? []);
  const kept = new URLSearchParams();
  // 空の区切り（?&、&&、終わりの &）も、値を変えずにキーだけを増やせるので外す
  let dropped = url.search.slice(1).split('&').some((part) => part === '');
  for (const [name, value] of url.searchParams) {
    if (allowed.has(name) && !kept.has(name)) kept.append(name, value);
    else dropped = true;
  }
  if (!dropped) return null;
  const search = kept.toString();
  return search ? `${url.pathname}?${search}` : url.pathname;
}

export const CANONICAL_ORIGIN = 'https://ludion.ai';

/** 検索エンジンに見せる本当の URL。workers.dev で開かれても ludion.ai を指す。 */
export const canonicalUrl = (path: string) => `${CANONICAL_ORIGIN}${path}`;

/** 共有の画像の絶対 URL に使うオリジン。workers.dev で開かれても、ludion.ai の人に workers.dev の URL を返さない。 */
export function shareOrigin(requestUrl: string): string {
  const url = new URL(requestUrl);
  return url.hostname.endsWith('.workers.dev') ? CANONICAL_ORIGIN : url.origin;
}
