// Vite の plugin（vite.config.ts）が用意するモジュール。
// React の木はブラウザ向けの型（DOM）で書くので、Worker の型検査には持ち込まない（src/ は tsc -p . が検査する）。

declare module 'virtual:ludion/entry-server' {
  import type { PageData, SiteView } from '../src/data/pages';
  export function renderApp(options: { location: string; page: PageData | null; site: SiteView }): Promise<ReadableStream<Uint8Array>>;
}
