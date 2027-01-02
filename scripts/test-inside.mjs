// テストの「中身」：押している間だけ光る、ボタン 1 つと明かり 1 つ。回路と、手で書いた 48 バイトのプログラム。
// e2e/power.rules.spec.ts と、テストの置き場（test-server.mjs）が、同じ物を使う。

/** チップの命令（Thumb）。0x24 からの 3 つは、使う番地 */
const CODE = [
  0x4808, 0x2105, 0x6001, // 足 0 を、プログラムが動かす足にする
  0x4808, 0x214a, 0x6001, // 足 1 を、引き上げて見る
  0x4807, 0x2101, 0x6241, // 足 0 を、出す側にする
  0x6842, 0x2302, 0x421a, 0xd001, // くり返し：足 1 が低ければ（押されていれば）、2 つ先へ
  0x6181, 0xe7f9, // 足 0 を下げて、くり返しへ
  0x6141, 0xe7f7, // 足 0 を上げて、くり返しへ
  0xbf00,
];
const PLACES = [0x40014004, 0x4001c008, 0xd0000000];
export const PROGRAM = new Uint8Array([...new Uint8Array(Uint16Array.from(CODE).buffer), ...new Uint8Array(Uint32Array.from(PLACES).buffer)]);

/** 足 0 → 抵抗 → 明かり D1 → 地面。足 1 → ボタン SW1 → 地面 */
export const WIRING = {
  nets: 4,
  held: [],
  laws: [
    { law: 'ohm', a: 1, b: 2, ohm: 150 },
    { law: 'oneway', a: 2, b: 0, volts: 1.8, ohm: 10, light: 'D1' },
    { law: 'contact', a: 3, b: 0, ohm: 0.1 },
  ],
  pins: [
    [0, 1],
    [1, 3],
  ],
};
export const HANDS = [{ part: 'SW1', push: [0], bounce: 5 }];

/** 置き場に置く形（src/room/power/power.ts の readInside が読む）。チップの土台の方に、上のプログラムを入れる */
export const PACKED = JSON.stringify({ wiring: WIRING, hands: HANDS, flash: [[0x1000, 'AA==']] });
