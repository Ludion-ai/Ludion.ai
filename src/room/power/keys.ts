// 差した先に届いた番号を、字にする。番号の意味は、USB の決まり（HID Usage Tables）のとおり。記号の並びは、US の配列。

import type { Stroke } from './usb';

/** 届いたキー。letter なら、text は打たれる1字。そうでなければ、キーの名前 */
export interface Key {
  text: string;
  letter: boolean;
}

const KEYBOARD = 0x07;
const MEDIA = 0x0c;
const MODS: Record<number, string> = { 0: 'Ctrl', 1: 'Shift', 2: 'Alt', 3: 'Win' };
const SHIFT = 1;
/** 1字を打つキー（番号のはじめと、その並び。Shift を押していない時と、押している時） */
const ROWS: readonly (readonly [first: number, plain: string, shifted: string])[] = [
  [0x04, 'abcdefghijklmnopqrstuvwxyz', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
  [0x1e, '1234567890', '!@#$%^&*()'],
  [0x2c, " -=[]\\", ' _+{}|'],
  [0x33, ";'`,./", ':"~<>?'],
  [0x54, '/*-+', '/*-+'],
  [0x59, '1234567890.', '1234567890.'],
];
const NAMED: Record<number, string> = {
  0x28: 'Enter',
  0x29: 'Esc',
  0x2a: 'Backspace',
  0x2b: 'Tab',
  0x39: 'Caps Lock',
  0x46: 'Print Screen',
  0x49: 'Insert',
  0x4a: 'Home',
  0x4b: 'Page Up',
  0x4c: 'Delete',
  0x4d: 'End',
  0x4e: 'Page Down',
  0x4f: '→',
  0x50: '←',
  0x51: '↓',
  0x52: '↑',
  0x58: 'Enter',
};
const PLAYED: Record<number, string> = { 0xb5: '⏭', 0xb6: '⏮', 0xcd: '⏯', 0xe2: 'Mute', 0xe9: 'Vol +', 0xea: 'Vol −' };

function letterOf(usage: number, shift: boolean): string | null {
  for (const [first, plain, shifted] of ROWS) {
    const letter = (shift ? shifted : plain)[usage - first];
    if (letter !== undefined) return letter;
  }
  return null;
}

function nameOf(usage: number): string | null {
  if (usage >= 0x3a && usage <= 0x45) return `F${usage - 0x39}`;
  return NAMED[usage] ?? null;
}

/** 字にも名前にもできない番号は null */
export function readKey({ page, usage, mods }: Stroke): Key | null {
  if (page === MEDIA) return PLAYED[usage] ? { text: PLAYED[usage], letter: false } : null;
  if (page !== KEYBOARD) return null;
  // 右と左の Ctrl などは、同じ名前（0xe0〜0xe7）
  const held = [...new Set(mods.map((mod) => (mod - 0xe0) % 4))].sort();
  const letter = letterOf(usage, held.includes(SHIFT));
  if (letter !== null && held.every((mod) => mod === SHIFT)) return { text: letter, letter: true };
  const plain = letterOf(usage, false);
  const name = plain === ' ' ? 'Space' : (plain?.toUpperCase() ?? nameOf(usage));
  return name ? { text: [...held.map((mod) => MODS[mod]), name].join(' + '), letter: false } : null;
}
