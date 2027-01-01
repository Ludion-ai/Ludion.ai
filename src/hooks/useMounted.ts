import { useSyncExternalStore } from 'react';

const never = () => () => undefined;

/** ブラウザで、もう動いているか。Worker が描く時と、載る時は false（HTML と食い違わないように） */
export const useMounted = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
