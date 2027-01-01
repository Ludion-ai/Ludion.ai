import { useSyncExternalStore } from 'react';
import type { Shelf } from '../../room/library';
import { room, START, type Screen } from '../../room/room';

const NOTHING: Shelf = { things: [], state: 'idle' };

/** 部屋の、今の画面。Worker が描く時と、載る前は、はじめの形 */
export const useScreen = (): Screen => useSyncExternalStore(room.subscribe, room.snapshot, () => START);

/** わたしの物 */
export const useShelf = (): Shelf => useSyncExternalStore(room.library.subscribe, room.library.snapshot, () => NOTHING);
