import { StrictMode } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { errorType, logError } from '../worker/log';
import { App, type Sites } from './App';
import { copyFor } from './copies';
import type { PageData, SiteView } from './data/pages';
import { LocaleProvider } from './hooks/useCopy';
import { PageDataProvider } from './hooks/usePageData';
import { SiteViewProvider } from './hooks/useSiteView';
import { localeOfPath, routerBasename } from './i18n';
import { InsideSite } from './sites/InsideSite';
import { SoonSite } from './sites/SoonSite';

const SITES: Sites = { soon: SoonSite, inside: InsideSite };

type RenderOptions = { location: string; page: PageData | null; site: SiteView };

/** Worker が HTML を作る（worker/ssr.ts）。main.tsx と同じ木にする。 */
export function renderApp({ location, page, site }: RenderOptions): Promise<ReadableStream<Uint8Array>> {
  const locale = localeOfPath(new URL(location, 'https://ludion.ai').pathname);
  return renderToReadableStream(
    <StrictMode>
      <StaticRouter location={location} basename={routerBasename(locale)}>
        <LocaleProvider locale={locale} copy={copyFor(locale)}>
          <SiteViewProvider value={site}>
            <PageDataProvider value={page}>
              <App sites={SITES} />
            </PageDataProvider>
          </SiteViewProvider>
        </LocaleProvider>
      </StaticRouter>
    </StrictMode>,
    { onError: (error) => logError('ssr_failed', { type: errorType(error) }) },
  );
}
