import { createContext, useContext } from 'react';
import type { SiteView } from '../data/pages';

const SiteViewContext = createContext<SiteView>('soon');

export const SiteViewProvider = SiteViewContext.Provider;

/** Worker が <html data-site="…"> に付けた形（worker/ssr.ts）。Worker の描画とブラウザで同じ値になる。 */
export const siteViewOfDocument = (): SiteView => (document.documentElement.dataset.site === 'inside' ? 'inside' : 'soon');

export const useSiteView = (): SiteView => useContext(SiteViewContext);

/** 中の画面か。 */
export const useInside = (): boolean => useContext(SiteViewContext) === 'inside';
