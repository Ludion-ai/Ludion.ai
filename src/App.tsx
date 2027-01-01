import type { ComponentType } from 'react';
import type { SiteView } from './data/pages';
import { useSiteView } from './hooks/useSiteView';

/**
 * 画面の形ごとの道（sites/）。Worker は両方を持つ（entry-server.tsx）。
 * ブラウザは、今のページの形の分だけを読んで渡す（main.tsx）。もう片方の画面の JS を読まないため。
 */
export type Sites = Partial<Record<SiteView, ComponentType>>;

export function App({ sites }: { sites: Sites }) {
  const view = useSiteView();
  const Site = sites[view];
  if (!Site) throw new Error(`画面の形 ${view} の道を読んでいない`);
  return <Site />;
}
