// はじめの画面に、かわるがわる浮かぶ例。だれにでも見せる物だけ。並びは、言葉（copy の room.home.ideas）と同じ。

import { madeShape } from '../room/shapes';
import type { Idea } from '../room/thing';

const SHAPES = (['keypad-4', 'lamp', 'light-3'] as const).map(madeShape);

export const ideasOf = (words: readonly string[]): readonly Idea[] => words.map((text, index) => ({ words: text, shape: SHAPES[index] }));
