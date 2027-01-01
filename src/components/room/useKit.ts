import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useCopy, useLocale } from '../../hooks/useCopy';
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect';
import { useMe } from '../../hooks/useMe';
import { usePageData } from '../../hooks/usePageData';
import { ideasOf } from '../../examples/ideas';
import { loadMore } from '../../examples/more';
import { Catalog } from '../../room/catalog';
import type { Source } from '../../room/library';
import { room, type Kit } from '../../room/room';
import { Wants } from '../../room/wants';
import { onSamples, samplesAreOn } from './samples';

/**
 * 部屋に、物の出どころをつなぐ。本当に頼んだ物、設計した物、棚の商品。運営には、見本（src/sample）と、まだ公開していない例も。
 * だれかが分かる（/api/me の答え）まで、つながない。見本と本物や、例どうしが、途中で入れ替わって見えないように。
 */
export function useKit(): void {
  const copy = useCopy();
  const locale = useLocale();
  const page = usePageData();
  const { user, ready, failed, operator } = useMe();
  const own = page?.kind === 'room' && page.own;
  const real = useRef<{ wants: Wants; catalog: Catalog } | null>(null);

  useIsomorphicLayoutEffect(() => {
    const wants: Wants = new Wants({ room, copy, locale, lookup: (words) => catalog.lookup(words) });
    const catalog: Catalog = new Catalog({ room, copy, products: page?.kind === 'room' ? page.products : [], begin: (words, like) => wants.begin(words, like) });
    real.current = { wants, catalog };
    // 本人だけの画面に来た人は、ログインしている。答えを待たずに、読み始める
    if (own) wants.hurry();
  }, []);

  const signed = user !== null || (failed && own);
  const known = ready || failed;
  const samples = useSyncExternalStore(onSamples, samplesAreOn, () => true);
  useEffect(() => {
    if (!known || !real.current) return;
    const { wants, catalog } = real.current;
    wants.signed = signed;
    const kit: Kit = { begin: (words, like) => wants.begin(words, like), market: () => catalog.things };
    let gone = false;
    const start = (sources: readonly Source[], next: Kit) => {
      void room.library.use(sources);
      room.use(next);
    };
    const ideas = ideasOf(copy.room.home.ideas);
    if (!operator) {
      room.suggest(ideas);
      start([wants, catalog], kit);
    } else {
      void Promise.all([loadMore(), locale === 'ja' && samples ? import('../../sample').catch(() => null) : null]).then(([more, sampled]) => {
        if (gone) return;
        room.suggest([...(more?.ideas[locale] ?? []), ...ideas]);
        const sample = sampled?.openSample(room, kit, more?.kinds);
        if (sample) start([sample, wants, catalog], sample);
        else start([wants, catalog], kit);
      });
    }
    return () => {
      gone = true;
    };
  }, [known, signed, operator, locale, samples]);
}
