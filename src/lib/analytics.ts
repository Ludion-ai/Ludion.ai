// GA4。本番へのデプロイのビルド（vite build --mode deploy）の、ludion.ai だけで動かす。ほかのビルドには計測のコードが入らない。
// ログインの情報は送らない。

const MEASUREMENT_ID = 'G-91CJFHRK88';
const PRODUCTION_HOST = 'ludion.ai';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * URL から検索語（q）を除く。UTM などのほかの値は、どこから来たかを見るのに要るので残す。
 * ログインの画面の next には、元のページの URL が検索語ごと入るので、これも除く。
 */
export function withoutSearchTerm(href: string): string {
  if (!href) return '';
  try {
    const url = new URL(href);
    url.searchParams.delete('q');
    url.searchParams.delete('next');
    return url.href;
  } catch {
    return '';
  }
}

function config(pageLocation: string, pageReferrer: string): Record<string, unknown> {
  return {
    page_location: pageLocation,
    page_referrer: pageReferrer,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  };
}

let current = '';

/** ページの読み込みが終わってから gtag.js を読む（最初の絵と回線を取り合わない）。 */
export function startAnalytics(): void {
  // 2つとも要る：ビルドの印だけだと workers.dev で動き、名前の確かめだけだと、手元のビルドを ludion.ai の名前で開くと動く
  if (import.meta.env.MODE !== 'deploy' || location.hostname !== PRODUCTION_HOST) return;
  window.dataLayer = window.dataLayer ?? [];
  window.gtag = function gtag() {
    // gtag.js は arguments そのものを受け取る決まり
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  current = withoutSearchTerm(location.href);
  window.gtag('js', new Date());
  window.gtag('config', MEASUREMENT_ID, config(current, withoutSearchTerm(document.referrer)));

  const load = () => {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
    document.head.append(script);
  };
  if (document.readyState === 'complete') load();
  else window.addEventListener('load', load, { once: true });
}

/** 同じページの中で URL が変わったとき。検索語だけが変わったときは数えない */
export function trackLocationChange(): void {
  if (!window.gtag) return;
  const next = withoutSearchTerm(location.href);
  if (next === current) return;
  const previous = current;
  current = next;
  window.gtag('event', 'page_view', { page_location: next, page_referrer: previous });
}
