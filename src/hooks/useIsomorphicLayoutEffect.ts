import { useEffect, useLayoutEffect } from 'react';

/** 描く前に動く useLayoutEffect。Worker では何もしない（警告を出さない）ほうを使う。 */
export const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
