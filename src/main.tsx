import { StrictMode, type ComponentType } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import type { Copy } from './copy';
import type { PageData, SiteView } from './data/pages';
import { LocaleProvider } from './hooks/useCopy';
import { PageDataProvider } from './hooks/usePageData';
import { SiteViewProvider, siteViewOfDocument } from './hooks/useSiteView';
import { localeOfPath, routerBasename, type Locale } from './i18n';
import { startAnalytics } from './lib/analytics';
import { startWhenArrived } from './lib/arrival';

declare global {
  interface Window {
    /** index.html のインラインのスクリプトが、別の言語へ移るときに立てる */
    __ldLeaving?: boolean;
  }
}

const locale = localeOfPath(window.location.pathname);
const site = siteViewOfDocument();

/**
 * 今のページの形の道と、今の言語の文字だけを読む。もう片方の形の画面と、ほかの言語の文字は読まない。
 * 読んだファイルは、動いたその場で中身を渡し、そろったその場で React が載る（lib/arrival.ts）。
 * Worker が HTML の頭の台本で、同じファイルを先に読み始めさせている（worker/ssr.ts の laterLoads）ので、ここで待つ段は増えない。
 */
const SITE_LOADERS: Record<SiteView, () => Promise<unknown>> = {
  soon: () => import('./arrive/site-soon'),
  inside: () => import('./arrive/site-inside'),
};
const COPY_LOADERS: Record<Locale, () => Promise<unknown>> = {
  ja: () => import('./arrive/words-ja'),
  en: () => import('./arrive/words-en'),
};

const container = document.getElementById('root')!;
/** Worker が HTML に埋め込んだ、ページのデータ（worker/ssr.ts）。 */
const embedded = document.getElementById('ld-page')?.textContent;
const page = embedded ? (JSON.parse(embedded) as PageData) : null;

const appOf = (Site: ComponentType, words: Copy) => (
  <StrictMode>
    <BrowserRouter basename={routerBasename(locale)}>
      <LocaleProvider locale={locale} copy={words}>
        <SiteViewProvider value={site}>
          <PageDataProvider value={page}>
            <App sites={{ [site]: Site }} />
          </PageDataProvider>
        </SiteViewProvider>
      </LocaleProvider>
    </BrowserRouter>
  </StrictMode>
);

// Worker が描いた HTML の上に載せる。別の言語へ移るところなら動かさない（GA4 に二重に送らない）
if (!window.__ldLeaving) {
  startAnalytics();
  startWhenArrived(site, locale, (Site, words) => {
    const app = appOf(Site, words);
    if (container.firstElementChild) hydrateRoot(container, app);
    else createRoot(container).render(app);
  });
  void Promise.all([SITE_LOADERS[site](), COPY_LOADERS[locale]()]).catch((error: unknown) => {
    // 読めなかったとき（回線が切れた、など）は、Worker が描いたページのまま残す
    console.error('ページの JS を読めなかった', error);
  });
}
