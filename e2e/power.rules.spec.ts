// 手で動かせる物の、電気の側（src/room/power）。画面を使わずに、回路の法則、チップの中のプログラム、差した先に届くキーを確かめる。

import { expect, test } from '@playwright/test';
import { HANDS, PROGRAM, WIRING } from '../scripts/test-inside.mjs';
import { Circuit, type Law, type Wiring } from '../src/room/power/circuit';
import { readKey } from '../src/room/power/keys';
import { type Hand, Live } from '../src/room/power/live';
import { Terminal } from '../src/room/power/terminal';
import { readFields, readReport, type Stroke } from '../src/room/power/usb';

const MS = 1e6;
const nobody = { joined: () => {}, stroke: () => {} };
/** 線 1 に 5 V の電源がつながった回路 */
const powered = (nets: number, laws: Law[]): Wiring => ({ nets, held: [[1, 5]], laws, pins: [] });
const LED: Law = { law: 'oneway', a: 2, b: 0, volts: 2.8, ohm: 12, light: 'D1' };

test('回路：抵抗で分けた電圧と、明かりの電流は、電気の法則のとおり。逆向きと、離れた所には流れない', () => {
  const half = new Circuit(powered(3, [
    { law: 'ohm', a: 1, b: 2, ohm: 1000 },
    { law: 'ohm', a: 2, b: 0, ohm: 1000 },
  ]));
  expect(half.solve([], []).volts[2]).toBeCloseTo(2.5, 4);

  const through: Law = { law: 'ohm', a: 1, b: 2, ohm: 220 };
  expect(new Circuit(powered(3, [through, LED])).solve([], []).lights[0]).toBeCloseTo((5 - 2.8) / (220 + 12), 6);
  expect(new Circuit(powered(3, [through, { ...LED, a: 0, b: 2 }])).solve([], []).lights[0]).toBeCloseTo(0, 6);

  const pressed = new Circuit(powered(3, [{ law: 'contact', a: 1, b: 2, ohm: 220 }, LED]));
  expect(pressed.solve([], [false]).lights[0]).toBeCloseTo(0, 6);
  expect(pressed.solve([], [true]).lights[0]).toBeCloseTo((5 - 2.8) / (220 + 12), 6);
});

test('回路：電圧で開く道は、越えた時だけつながる', () => {
  for (const [volts, flows] of [
    [5, true],
    [1, false],
  ] as const) {
    const wiring: Wiring = {
      nets: 5,
      held: [
        [1, 5],
        [3, volts],
      ],
      laws: [{ law: 'ohm', a: 1, b: 2, ohm: 220 }, { ...LED, b: 4 }, { law: 'gate', by: 3, a: 4, b: 0, volts: 1.5, ohm: 0.1 }],
      pins: [],
    };
    const [amps] = new Circuit(wiring).solve([], []).lights;
    if (flows) expect(amps).toBeCloseTo((5 - 2.8) / 232.1, 5);
    else expect(amps).toBeLessThan(1e-6);
  }
});

test('チップ：プログラムが、押されたことを足から読んで、明かりをつける。離すと消える', () => {
  const live = new Live({ wiring: WIRING, hands: HANDS, flash: [{ at: 0, bytes: PROGRAM }] }, nobody);
  const after = (ms: number): number => {
    live.run(live.nanos + ms * MS, () => true);
    return live.lights[0].amps;
  };
  expect(after(5)).toBeLessThan(1e-5);
  live.push('SW1', true);
  // 足の中の抵抗（50 Ω）、外の抵抗、明かりの中の抵抗
  expect(after(60)).toBeCloseTo((3.3 - 1.8) / (50 + 150 + 10), 3);
  live.push('SW1', false);
  expect(after(200)).toBeLessThan(1e-5);
  expect(live.dead).toBe(false);
});

test('チップのない物も、回路だけで動く', () => {
  const hands: Hand[] = [{ part: 'SW1', push: [0], bounce: 5 }];
  const live = new Live({ wiring: powered(3, [{ law: 'contact', a: 1, b: 2, ohm: 220 }, LED]), hands, flash: [] }, nobody);
  live.push('SW1', true);
  live.run(100 * MS, () => true);
  expect(live.lights[0].amps).toBeCloseTo((5 - 2.8) / 232, 5);
  live.push('SW1', false);
  live.run(400 * MS, () => true);
  expect(live.lights[0].amps).toBeLessThan(1e-6);
});

test('差した先：物が自分で言う表から、どのキーが押されたかを読む', () => {
  // ふつうのキーボードの表。Shift などの 8 ビット、空きの 1 バイト、いっしょに押せる 6 つ
  const keyboard = Uint8Array.from([0x05, 0x01, 0x09, 0x06, 0xa1, 0x01, 0x05, 0x07, 0x19, 0xe0, 0x29, 0xe7, 0x15, 0x00, 0x25, 0x01, 0x75, 0x01, 0x95, 0x08, 0x81, 0x02, 0x95, 0x01, 0x75, 0x08, 0x81, 0x01, 0x95, 0x06, 0x75, 0x08, 0x15, 0x00, 0x25, 0x65, 0x05, 0x07, 0x19, 0x00, 0x29, 0x65, 0x81, 0x00, 0xc0]);
  expect([...readReport(readFields(keyboard), Uint8Array.of(0x02, 0, 0x04, 0x1e, 0, 0, 0, 0))].sort()).toEqual([0x70004, 0x7001e, 0x700e1].sort());
  // 音量などの表。報告に、番号（2）が付く
  const media = Uint8Array.from([0x05, 0x0c, 0x09, 0x01, 0xa1, 0x01, 0x85, 0x02, 0x15, 0x00, 0x26, 0x9c, 0x02, 0x19, 0x00, 0x2a, 0x9c, 0x02, 0x75, 0x10, 0x95, 0x01, 0x81, 0x00, 0xc0]);
  expect([...readReport(readFields(media), Uint8Array.of(2, 0xe9, 0))]).toEqual([0xc00e9]);
  expect(readReport(readFields(media), Uint8Array.of(1, 0xe9, 0)).size).toBe(0);
});

test('差した先の画面：打った字が並ぶ。Enter、Backspace、^C、押し続けた時のくり返し、音量', () => {
  const SHIFT = 0xe1;
  const CTRL = 0xe0;
  const key = (usage: number, mods: number[] = [], page = 7): Stroke => ({ down: true, page, usage, mods });
  const terminal = new Terminal();
  const tap = (stroke: Stroke) => {
    terminal.hear(stroke);
    terminal.hear({ ...stroke, down: false });
  };
  tap(key(0x04));
  tap(key(0x05, [SHIFT]));
  expect(terminal.rows).toEqual(['aB']);
  tap(key(0x2a));
  tap(key(0x28));
  tap(key(0x06, [CTRL]));
  expect(terminal.rows).toEqual(['a', '^C', '']);

  // 押し続けると、少し待ってから、くり返す
  terminal.hear(key(0x1b));
  terminal.tick(0.3);
  expect(terminal.rows.at(-1)).toBe('x');
  terminal.tick(0.25);
  expect(terminal.rows.at(-1)).toBe('xxx');
  terminal.hear({ ...key(0x1b), down: false });
  terminal.tick(1);
  expect(terminal.rows.at(-1)).toBe('xxx');

  tap(key(0xe9, [], 0x0c));
  expect(terminal.note).toEqual({ text: 'Vol +', level: 9 / 16 });
  terminal.tick(2);
  expect(terminal.note).toBeNull();
  expect(readKey(key(0x29, [CTRL, SHIFT]))).toEqual({ text: 'Ctrl + Shift + Esc', letter: false });
});
