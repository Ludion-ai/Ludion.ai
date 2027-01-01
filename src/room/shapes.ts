// 作られた物の、立体の形と、部品の名前。要る時に、要る物だけを読む。

import type { MadeSlug } from '../made';
import keypad4 from './shapes/keypad-4.shape?url';
import keypadKnob from './shapes/keypad-knob.shape?url';
import lamp from './shapes/lamp.shape?url';
import light3 from './shapes/light-3.shape?url';
import type { Shape } from './thing';

const URLS: Record<MadeSlug, string> = { 'keypad-4': keypad4, 'keypad-knob': keypadKnob, lamp, 'light-3': light3 };

/** 基板の上の記号、種類、値 */
export type Part = [ref: string, kind: string, value: string];

const PARTS: Record<MadeSlug, () => Promise<{ default: unknown }>> = {
  'keypad-4': () => import('./shapes/keypad-4.parts.json'),
  'keypad-knob': () => import('./shapes/keypad-knob.parts.json'),
  lamp: () => import('./shapes/lamp.parts.json'),
  'light-3': () => import('./shapes/light-3.parts.json'),
};

export const madeShape = (slug: MadeSlug): Shape => ({
  key: slug,
  load: async () => (await import('./stage/model')).Model.load(URLS[slug]),
});

export const madeParts = async (slug: MadeSlug): Promise<readonly Part[]> => (await PARTS[slug]()).default as Part[];
