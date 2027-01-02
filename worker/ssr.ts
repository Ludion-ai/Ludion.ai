// HTML を Worker で作る。Vite が作った index.html（JS と CSS の URL が入っている）の #root に、React の描画を流し込む。
// ページのデータは HTML の中の JSON に入れ、ブラウザで取り直さない。

import type { Context } from 'hono';
import { renderApp } from 'virtual:ludion/entry-server';
import type { PageData, SiteView } from '../src/data/pages';
import { localeOfPath, localizedPath, type Locale } from '../src/i18n';
import { canonicalUrl } from './cachePolicy';
import type { Env } from './env';
import { siteModeOf } from './siteMode';

const ROOT = '<div id="root"></div>';
const ROOT_OPEN = '<div id="root">';
const TITLE = /<title>[^<]*<\/title>/;
/** ブラウザが後から読むファイルの一覧（vite.config.ts の preloadLater）。印は、サイトの形（site:…）と言語（copy:…） */
const LATER_PRELOAD = /<link rel="modulepreload"[^>]*? href="([^"]+)" data-ld-load="([^"]*)">/g;
const ENTRY_SCRIPT = '<script type="module"';

/**
 * 後から読むファイルのうち、今のページの形と言語の物だけを、先に読み始めさせる。ほかの形と言語のファイルは読ませない。
 * <link rel="modulepreload"> のままだと、最初の絵に要る CSS と回線を取り合って、最初の絵が遅れる。
 * そこで、CSS が届いた後に動く台本（type="module" は、文書を読み終えて CSS が届くまで待つ）で、読み始める。
 * 入口の JS より前に置く（module の台本は書いた順に動くので、後ろに置くと、入口の JS が届くまで待ってしまう）。
 * 先読みの <link> ではなく、<script type="module"> として足す。ブラウザは、足した台本が動き終わるまで load を待つ。
 * 足したファイルは、動いたその場で中身を入口の JS へ渡し、そろったその場で React が載り始める（src/lib/arrival.ts）。
 * だから前と同じく、React は load より前に載り始める（load の直後に押したり書いたりしても届く）。
 */
export function laterLoads(head: string, site: SiteView, locale: Locale): string {
  const files: string[] = [];
  const rest = head.replace(LATER_PRELOAD, (_tag, href: string, marks: string) => {
    const list = marks.split(' ');
    if (list.includes(`site:${site}`) || list.includes(`copy:${locale}`)) files.push(href);
    return '';
  });
  const at = rest.indexOf(ENTRY_SCRIPT);
  if (!files.length || at < 0) return rest;
  const script = `<script type="module">for(const h of ${JSON.stringify(files)}){const s=document.createElement("script");s.type="module";s.crossOrigin="";s.src=h;document.head.append(s)}</script>`;
  return rest.slice(0, at) + script + rest.slice(at);
}

const encoder = new TextEncoder();

/** <script> の中に安全に置ける JSON。商品の名前などに </script> があっても抜けられないようにする。 */
function embedJson(value: unknown): string {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

/** 前の文字列、React の流れ、後ろの文字列を、1本の流れにする。 */
function surround(before: string, body: ReadableStream<Uint8Array>, after: string): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let stage: 'before' | 'body' | 'done' = 'before';
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (stage === 'before') {
        stage = 'body';
        controller.enqueue(encoder.encode(before));
        return;
      }
      if (stage === 'done') return;
      const { done, value } = await reader.read();
      if (done) {
        stage = 'done';
        controller.enqueue(encoder.encode(after));
        controller.close();
      } else {
        controller.enqueue(value);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 共有され、検索に出るページの <title>、説明、OG、canonical。 */
export interface PageHead {
  title: string;
  /** meta の説明と og:description。なければ付けない */
  description?: string;
  /** og:image の絶対 URL。なければ付けない */
  image?: string;
  /** 言語のない道（/p/x）。rel=canonical と、言語の対応（hreflang）をここから作る */
  path?: string;
}

function headTags({ title, description, image, path }: PageHead, locale: Locale): string {
  const text = escapeHtml(title);
  const tags = [`<title>${text}</title>`, `<meta property="og:title" content="${text}">`];
  if (description) {
    const about = escapeHtml(description);
    tags.push(`<meta name="description" content="${about}">`, `<meta property="og:description" content="${about}">`);
  }
  if (image) tags.push(`<meta property="og:image" content="${escapeHtml(image)}">`);
  tags.push('<meta name="twitter:card" content="summary_large_image">');
  tags.push(`<meta property="og:locale" content="${locale === 'ja' ? 'ja_JP' : 'en_US'}">`);
  if (path) {
    const ja = escapeHtml(canonicalUrl(path));
    const en = escapeHtml(canonicalUrl(localizedPath('en', path)));
    tags.push(
      `<link rel="canonical" href="${locale === 'ja' ? ja : en}">`,
      `<link rel="alternate" hreflang="ja" href="${ja}">`,
      `<link rel="alternate" hreflang="en" href="${en}">`,
      `<link rel="alternate" hreflang="x-default" href="${en}">`,
    );
  }
  return tags.join('');
}

/**
 * 中の画面だけの頭。
 * - 印と、ホーム画面に置いた時の姿。置くと、ブラウザの枠なしで開く
 * - ページを読み直して移る時も、にじんで替わる（View Transitions。効かないブラウザでは何も起きない）。動きを減らす設定では頼まない
 * - 部屋の明かりを消している人には、はじめの1枚から暗く描く。この端末だけの選びなので、ブラウザの側で読む（src/room/lamp.ts の isDark と dress と同じ）
 */
const INSIDE_HEAD =
  '<link rel="icon" href="/site/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/site/icon-180.png"><link rel="manifest" href="/site/app.webmanifest">' +
  '<style>@media (prefers-reduced-motion: no-preference){@view-transition{navigation:auto}}</style>' +
  "<script>try{var l=localStorage.getItem('ld-lamp');if(l==='off'||l==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches){document.documentElement.setAttribute('data-night','');document.querySelector('meta[name=\"theme-color\"]').content='#000000'}}catch(e){}</script>";
/** ブラウザの枠の色。INSIDE_HEAD は、この色を書きかえるので、すぐ後ろに置く */
const THEME = /<meta name="theme-color"[^>]*>/;
/** 中の画面は、切り欠きと角の丸い所まで使う（よけるのは room.css の --above と --below） */
const VIEWPORT = 'width=device-width, initial-scale=1';
const INSIDE_VIEWPORT = `${VIEWPORT}, viewport-fit=cover`;

export interface DocumentOptions {
  page?: PageData | null;
  head?: PageHead;
  status?: 200 | 404;
  /**
   * 中の画面として描く。準備中は、道が運営だと確かめた後にだけ立てる（worker/siteView.ts）。
   * 立てた応答は人によって変わるので、道の側でキャッシュさせない。"live" では、立てなくてもどの画面も中の形になる
   */
  inside?: boolean;
}

export async function renderDocument(c: Context<{ Bindings: Env }>, { page = null, head: pageHead, status = 200, inside = false }: DocumentOptions): Promise<Response> {
  const site: SiteView = inside || siteModeOf(c.env) === 'live' ? 'inside' : 'soon';
  const url = new URL(c.req.url);
  // index.html はビルドの結果（開発では Vite が変換したもの）
  const templateResponse = await c.env.ASSETS.fetch(new Request(new URL('/', url)));
  const [head, tail] = (await templateResponse.text()).split(ROOT);
  if (tail === undefined) throw new Error(`index.html に ${ROOT} がない（${templateResponse.status}）`);
  const locale = localeOfPath(url.pathname);
  // ブラウザの React が、Worker と同じ形で載るための印（src/hooks/useSiteView.tsx）
  const marks = `data-site="${site}" lang="${locale}"`;
  const withTitle = pageHead ? laterLoads(head, site, locale).replace(TITLE, () => headTags(pageHead, locale)) : laterLoads(head, site, locale);
  const marked = withTitle.replace('<html lang="ja">', `<html ${marks}>`);
  const documentHead = site === 'inside' ? marked.replace(THEME, (theme) => theme + INSIDE_HEAD).replace(VIEWPORT, INSIDE_VIEWPORT) : marked;

  const app = await renderApp({ location: url.pathname + url.search, page, site });
  const data = page ? `<script type="application/json" id="ld-page">${embedJson(page)}</script>` : '';
  const html = surround(`${documentHead}${ROOT_OPEN}`, app, `</div>${data}${tail}`);
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
