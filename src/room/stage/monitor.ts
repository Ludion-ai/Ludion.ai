// 差した先の画面。字が届く物の、後ろに立つ。打たれた字を、黒い画面に、大きく出す。物との間は、線でつながる。

import { CanvasTexture, CatmullRomCurve3, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, type Shape, SRGBColorSpace, TubeGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Note, Terminal } from '../power/terminal';
import { Actor, type Socket } from './actor';
import type { Size } from './box';
import { rounded } from './card';
import { plastic } from './materials';
import type { Free } from './nook';

/** 画面の大きさ、台から浮いている高さ、後ろへの傾き（mm、ラジアン）。物が大きければ、全体を大きくする */
const PANEL = { width: 124, height: 74, thick: 2.4, corner: 5, rise: 13, lean: 0.13 } as const;
const FOOT = { width: 44, depth: 32, thick: 1.5 } as const;
/** 物の幅に対する、画面の幅。物との間と、来る前にいる所（mm） */
const WIDER = 1.52;
const GAP = 15;
const AWAY = 470;
/** 字の大きさ、1字の幅、行の間、ふちとの間（mm）。1行の字の数と、行の数 */
const TYPE = { size: 11, wide: 6.6, line: 14.6, left: 8.4, top: 8.2 } as const;
const COLUMNS = Math.floor((PANEL.width - TYPE.left * 2 + 0.01) / TYPE.wide);
const LINES = Math.floor((PANEL.height - TYPE.top * 2 + 0.01) / TYPE.line + 0.2);
const FONT = 'ui-monospace, "SF Mono", Menlo, "Cascadia Mono", Consolas, monospace';
/** 1mm の点の数 */
const DOTS = 11;
/** カーソルが、点いて消えるまで（秒） */
const BLINK = 1.06;
const PROMPT = '> ';
/** 線の太さ（半径）と、差す所の大きさ（mm） */
const CABLE = 1.55;
const PLUG = { long: 15, wide: 10.5, tall: 5.4 } as const;

const upright = (shape: Shape, thick: number) => new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 12 });

/** 画面に入る行だけを、折り返して並べる。終わりに、カーソルのある所 */
function wrap(rows: readonly string[]): { lines: { text: string; first: boolean }[]; row: number; column: number } {
  const lines = rows.flatMap((row) => {
    const text = PROMPT + row;
    // いっぱいになった行の次には、カーソルのための空いた行が要る
    return Array.from({ length: Math.floor(text.length / COLUMNS) + 1 }, (_, index) => ({ text: text.slice(index * COLUMNS, (index + 1) * COLUMNS), first: index === 0 }));
  });
  const shown = lines.slice(-LINES);
  return { lines: shown, row: shown.length - 1, column: shown[shown.length - 1].text.length };
}

/** 音量の絵：右へ音の出る形と、どれだけかの棒 */
function drawVolume(pen: CanvasRenderingContext2D, x: number, y: number, level: number): void {
  pen.beginPath();
  for (const [px, py] of [[-4.2, -1.3], [-2.2, -1.3], [0.4, -3.6], [0.4, 3.6], [-2.2, 1.3], [-4.2, 1.3]]) pen.lineTo(x + px, y + py);
  pen.closePath();
  pen.fill();
  pen.lineWidth = 0.8;
  pen.lineCap = 'round';
  [2.4, 4.4].forEach((radius, index) => {
    if (level <= index * 0.5) return;
    pen.beginPath();
    pen.arc(x + 0.6, y, radius, -0.8, 0.8);
    pen.stroke();
  });
  const bar = { from: x + 9, long: 42, tall: 2.6 };
  const { globalAlpha } = pen;
  for (const [long, alpha] of [[bar.long, 0.25], [bar.long * level, 1]] as const) {
    if (long <= 0) continue;
    pen.globalAlpha = globalAlpha * alpha;
    pen.beginPath();
    pen.roundRect(bar.from, y - bar.tall / 2, Math.max(long, bar.tall), bar.tall, bar.tall / 2);
    pen.fill();
  }
  pen.globalAlpha = globalAlpha;
}

export class Monitor extends Actor {
  private readonly picture = document.createElement('canvas');
  private readonly texture = new CanvasTexture(this.picture);
  private readonly stand = new Group();
  private readonly cursor: Mesh;
  private readonly cable: Mesh;
  private readonly plug: Mesh;
  private terminal: Terminal | null = null;
  private blink = 0;
  private times = 1;
  /** 物の真ん中から、画面までの遠さ（mm） */
  private far = 60;
  private drawn = '';

  constructor() {
    super({ el: 25, span: 140, at: 48, top: PANEL.height + PANEL.rise });
    this.solid = true;
    const { width, height, thick, corner, rise, lean } = PANEL;
    this.picture.width = width * DOTS;
    this.picture.height = height * DOTS;
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
    const metal = new MeshStandardMaterial({ color: 0xdfe0e4, metalness: 0.75, roughness: 0.36 });
    const panel = new Group();
    const back = new Mesh(upright(rounded(width, height, corner), thick), metal);
    back.position.z = -thick;
    const glass = new Mesh(upright(rounded(width - 1, height - 1, corner - 0.5), 0.05), plastic(0x060607, { roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.16, envMapIntensity: 0.5 }));
    const ink = { transparent: true, toneMapped: false, depthWrite: false } as const;
    const words = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: this.texture, ...ink }));
    words.position.z = 0.12;
    this.cursor = new Mesh(new PlaneGeometry(TYPE.wide * 0.94, TYPE.size * 1.12), new MeshBasicMaterial({ color: 0xffffff, ...ink }));
    panel.add(back, glass, words, this.cursor);
    for (const child of panel.children) child.position.y += height / 2;
    for (const thin of [words, this.cursor]) thin.userData.noShadow = true;
    panel.position.y = rise;
    panel.rotation.x = -lean;
    const neck = new Mesh(new RoundedBoxGeometry(17, rise + 24, 1.8, 2, 0.7), metal);
    neck.position.set(0, (rise + 24) / 2, -thick - 4.6);
    const foot = new Mesh(upright(rounded(FOOT.width, FOOT.depth, 4), FOOT.thick).rotateX(-Math.PI / 2), metal);
    foot.position.z = -thick - 2;
    this.stand.add(panel, neck, foot);

    const rubber = plastic(0xe9e9ec, { roughness: 0.6, clearcoat: 0.1 });
    this.cable = new Mesh(new PlaneGeometry(1, 1), rubber);
    this.plug = new Mesh(new RoundedBoxGeometry(PLUG.wide, PLUG.tall, PLUG.long, 4, 2.2), rubber);
    this.body.add(this.stand, this.cable, this.plug);
  }

  /** この物の後ろに立つ。物の大きさに合わせる */
  attach(terminal: Terminal, [width, depth]: Size): void {
    const across = Math.hypot(width, depth);
    this.terminal = terminal;
    this.times = (across * WIDER) / PANEL.width;
    this.far = across / 2 + GAP * this.times;
    this.stand.scale.setScalar(this.times);
    this.drawn = '';
  }

  /** 画面と、その前の物が、両方入る写し方。usual は、物だけの時の、カメラの高さ（度）。上か下がせまい時は、少し引いて、空いている所の真ん中に */
  both(usual: number, { up, down }: Free): { el: number; span: number; at: number } {
    const el = Math.min(usual, 25);
    const angle = (el * Math.PI) / 180;
    const tall = (PANEL.rise + PANEL.height) * this.times;
    const top = tall * Math.cos(angle) + this.far * Math.sin(angle);
    const bottom = -(this.far - GAP * this.times) * 0.72 * Math.sin(angle);
    const span = Math.max(PANEL.width * this.times * 1.12, ((top - bottom) * 1.06) / (up + down));
    return { el, span, at: (top + bottom + (down - up) * span) / 2 / Math.cos(angle) };
  }

  /** 後ろから来る、後ろへ去る（share が 0〜1）。線は、来てから、物の口に差さる */
  place(share: number, socket: Socket | null): void {
    this.stand.position.z = -this.far - (1 - share) * AWAY;
    const linked = socket !== null && share > 0.5;
    this.cable.visible = this.plug.visible = linked;
    if (linked) this.link(socket, Math.min(1, (share - 0.5) / 0.48));
  }

  /** 物の口から、物のまわりを近い方へ回って、画面の足の後ろまで。near は、差さるまで（0〜1） */
  private link({ at, out }: Socket, near: number): void {
    const key = [at.x, at.z, out.x, out.z, near, this.stand.position.z].map((value) => value.toFixed(1)).join();
    if (key === this.drawn) return;
    this.drawn = key;
    const from = at.clone().addScaledVector(out, (1 - near) * 26);
    const tail = from.clone().addScaledVector(out, PLUG.long);
    this.plug.position.copy(from).addScaledVector(out, PLUG.long / 2 - 0.4);
    this.plug.lookAt(this.plug.position.clone().add(out));
    const turn = Math.atan2(out.x, -out.z);
    const radius = Math.hypot(tail.x, tail.z) + 9;
    const points = [tail, tail.clone().addScaledVector(out, 7).setY(tail.y * 0.55)];
    const steps = Math.ceil(Math.abs(turn) / 0.5);
    for (let step = 1; step < steps; step += 1) {
      const angle = turn * (1 - step / steps);
      points.push(new Vector3(Math.sin(angle) * radius, CABLE, -Math.cos(angle) * radius));
    }
    const end = this.stand.position.z - 9 * this.times;
    points.push(new Vector3(0, CABLE + 1, Math.min(end, -radius * 0.6)));
    this.cable.geometry.dispose();
    this.cable.geometry = new TubeGeometry(new CatmullRomCurve3(points, false, 'centripetal'), 56, CABLE, 10);
  }

  private draw({ rows, note }: Terminal): void {
    const pen = this.picture.getContext('2d');
    if (!pen) return;
    const { width, height } = PANEL;
    pen.setTransform(DOTS, 0, 0, DOTS, 0, 0);
    pen.clearRect(0, 0, width, height);
    pen.font = `500 ${TYPE.size}px ${FONT}`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillStyle = '#fff';
    const { lines, row, column } = wrap(rows);
    lines.forEach(({ text, first }, index) =>
      [...text].forEach((letter, at) => {
        pen.globalAlpha = first && at < PROMPT.length ? 0.42 : 1;
        pen.fillText(letter, TYPE.left + (at + 0.5) * TYPE.wide, TYPE.top + (index + 0.5) * TYPE.line);
      }),
    );
    pen.globalAlpha = 1;
    if (note) this.remark(pen, note);
    this.cursor.position.x = -width / 2 + TYPE.left + (column + 0.5) * TYPE.wide;
    this.cursor.position.y = height - TYPE.top - (row + 0.5) * TYPE.line;
    this.cursor.position.z = 0.14;
    this.texture.needsUpdate = true;
  }

  /** 字にならないキーの名前か、音量を、下の真ん中に */
  private remark(pen: CanvasRenderingContext2D, { text, level }: Note): void {
    const { width, height } = PANEL;
    const y = height - 15;
    pen.font = `600 7px -apple-system, 'Inter Variable', 'Segoe UI', sans-serif`;
    const long = level === undefined ? pen.measureText(text).width + 12 : 68;
    pen.fillStyle = '#2c2c2f';
    pen.beginPath();
    pen.roundRect((width - long) / 2, y - 7, long, 14, 7);
    pen.fill();
    pen.fillStyle = pen.strokeStyle = '#fff';
    if (level === undefined) pen.fillText(text, width / 2, y + 0.3);
    else drawVolume(pen, (width - long) / 2 + 10, y, level);
  }

  update(dt: number): boolean {
    let live = this.base(dt);
    const { terminal, cursor } = this;
    if (!terminal) return live;
    terminal.tick(dt);
    this.blink += dt;
    if (terminal.changed) {
      terminal.changed = false;
      this.draw(terminal);
      this.blink = 0;
      live = true;
    }
    const on = this.blink % BLINK < BLINK / 2;
    if (on !== cursor.visible) {
      cursor.visible = on;
      live = true;
    }
    return live;
  }
}
