// 人に見せる絵：物と、名前と、1行だけの、1枚の紙。この端末の中で作る。送るのは、押した人だけ。

import { MARK_PATH } from '../components/LudionMark';

/** 紙の大きさ（px）。スマホで、いちばん大きく出る 4:5 */
export const POSTER = { width: 1600, height: 2000 } as const;

/** 物の絵の一辺（px）と、上のふちからの間（絵の中の上が空いているので、少しはみ出す） */
const PICTURE = { side: 1600, top: -50 } as const;
/** 字の幅の限り */
const WIDE = 1360;
/** 名前の字の大きさ。長い名前は、3行に入るまで小さくする */
const NAME = { sizes: [112, 96, 80, 64], lines: 3, leading: 1.18 } as const;
const LINE = { size: 54, leading: 1.4 } as const;
/** いちばん下の行：Ludion の印と、実物の写真でないこと。mark は印の幅、gap は字との間 */
const FOOT = { size: 40, bottom: 104, mark: 62, gap: 24 } as const;
/** 名前の上のはし */
const WORDS = 1452;
/** 行の頭に置かない字 */
const STAYS = /^[、。，．・！？!?,.）」』】〕)\]…ー\s]/;

interface Words {
  name: string;
  line: string;
  /** 実物の写真でないこと */
  note: string;
}

interface Look {
  /** 字の書体と、紙と字の色（画面と同じ） */
  font: string;
  paper: string;
  ink: string;
  quiet: string;
}

/** 言葉の切れ目で分ける。切れ目が分からないブラウザでは、1字ずつ */
function piecesOf(text: string): string[] {
  const pieces = 'Segmenter' in Intl ? Array.from(new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text), ({ segment }) => segment) : [...text];
  return pieces.reduce<string[]>((all, piece) => {
    if (all.length > 0 && STAYS.test(piece)) all[all.length - 1] += piece;
    else all.push(piece);
    return all;
  }, []);
}

/** 幅に入るように、行に分ける */
function wrap(pen: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let now = '';
  for (const piece of piecesOf(text)) {
    if (now && pen.measureText((now + piece).trimEnd()).width > width) {
      lines.push(now.trimEnd());
      now = piece.trimStart();
    } else now += piece;
  }
  return [...lines, now.trimEnd()];
}

/** 行の数を増やさずに、長さをそろえる（text-wrap: balance と同じ） */
function balance(pen: CanvasRenderingContext2D, text: string, width: number): string[] {
  let best = wrap(pen, text, width);
  for (let narrow = width * 0.95; narrow > width * 0.3; narrow -= width * 0.05) {
    const next = wrap(pen, text, narrow);
    if (next.length > best.length) break;
    best = next;
  }
  return best;
}

/** 紙を1枚作る。picture は、正方形の物の絵 */
export async function poster(picture: HTMLCanvasElement, { name, line, note }: Words, { font, paper, ink, quiet }: Look): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('絵を描けない');
  const face = (weight: number, size: number) => `${weight} ${size}px ${font}`;
  // 字の書体は、使う字の分だけを読むので、先に読んでおく
  await Promise.all([document.fonts.load(face(600, NAME.sizes[0]), name), document.fonts.load(face(400, LINE.size), line + note)]);

  canvas.width = POSTER.width;
  canvas.height = POSTER.height;
  const middle = POSTER.width / 2;
  pen.fillStyle = paper;
  pen.fillRect(0, 0, POSTER.width, POSTER.height);
  pen.drawImage(picture, middle - PICTURE.side / 2, PICTURE.top, PICTURE.side, PICTURE.side);
  pen.textAlign = 'center';
  pen.textBaseline = 'top';

  let y: number = WORDS;
  const write = (lines: readonly string[], leading: number) => {
    for (const one of lines) {
      pen.fillText(one, middle, y);
      y += leading;
    }
  };
  pen.fillStyle = ink;
  let lines: string[] = [];
  let size: number = NAME.sizes[0];
  for (size of NAME.sizes) {
    pen.font = face(600, size);
    lines = balance(pen, name, WIDE);
    if (lines.length <= NAME.lines) break;
  }
  if (lines.length > NAME.lines) lines = [...lines.slice(0, NAME.lines - 1), `${lines[NAME.lines - 1]}…`];
  // 行が増えたら、上へ伸ばす
  y -= (lines.length - 1) * size * NAME.leading * 0.7;
  write(lines, size * NAME.leading);
  y += 14;
  pen.fillStyle = quiet;
  pen.font = face(400, LINE.size);
  if (line) write(balance(pen, line, WIDE).slice(0, 2), LINE.size * LINE.leading);

  pen.font = face(400, FOOT.size);
  pen.textAlign = 'left';
  pen.textBaseline = 'middle';
  const left = middle - (FOOT.mark + FOOT.gap + pen.measureText(note).width) / 2;
  const foot = POSTER.height - FOOT.bottom;
  pen.fillText(note, left + FOOT.mark + FOOT.gap, foot);
  pen.translate(left, foot - FOOT.mark / 2);
  pen.scale(FOOT.mark / 32, FOOT.mark / 32);
  pen.strokeStyle = ink;
  pen.lineWidth = 3.4;
  pen.stroke(new Path2D(MARK_PATH));

  return new Promise((resolve, reject) => canvas.toBlob((made) => (made ? resolve(made) : reject(new Error('絵にできない'))), 'image/png'));
}
