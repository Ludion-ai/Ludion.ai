// 運営の画面。ほかの人のページの JS に入れないよう、開いたときに読む。
import { lazy, Suspense, type ReactNode } from 'react';
import { usePageData } from '../hooks/usePageData';
import { NotFound } from '../pages/NotFound';

export const WantsPage = lazy(() => import('../pages/WantsPage').then((module) => ({ default: module.WantsPage })));
export const OpsPage = lazy(() => import('../pages/site/OpsPages').then((module) => ({ default: module.OpsPage })));
export const ProductsAdminPage = lazy(() => import('../pages/site/OpsPages').then((module) => ({ default: module.ProductsAdminPage })));

/** Worker が 404 と決めたページ（運営でない人が開いた、運営の画面）。画面も出さず、道があることを見せない。 */
export function UnlessNotFound({ children }: { children: ReactNode }) {
  return usePageData()?.kind === 'not-found' ? <NotFound /> : <Suspense fallback={null}>{children}</Suspense>;
}
