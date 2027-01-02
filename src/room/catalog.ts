// 見つけるに並ぶ、本物：設計した物（src/made.ts）と、棚の商品（D1）。どちらも、今はまだ買えない。

import type { Copy } from '../copy';
import type { Product } from '../data/pages';
import { MADE } from '../made';
import { MADE_FACTS } from '../made.data';
import type { Source } from './library';
import type { Kit, Room } from './room';
import { madeParts, madeShape, type Part } from './shapes';
import { sizeText } from './size';
import { type Act, makeThing, type Facts, type Host, type Thing } from './thing';

/** 形のない商品を見せる、白い箱の中の大きさ（mm） */
const PRODUCT_BOX = [70, 60, 46] as const;

interface Options {
  room: Room;
  copy: Copy;
  products: readonly Product[];
  /** 本当に頼む側 */
  begin: Kit['begin'];
}

export class Catalog implements Source {
  readonly things: readonly Thing[];
  private readonly begin: Kit['begin'];
  private readonly room: Room;
  private readonly copy: Copy;

  constructor({ room, copy, products, begin }: Options) {
    this.room = room;
    this.copy = copy;
    this.begin = begin;
    this.things = [...MADE.map(({ slug }) => this.made(slug)), ...products.map((product) => this.product(product))];
  }

  async open(path: string): Promise<Thing | null> {
    return this.things.find((thing) => thing.path === path) ?? null;
  }

  /** 「これを頼む」で作った言葉なら、その物の形で見せる */
  readonly lookup = (words: string): Pick<Thing, 'shape' | 'size'> | null => {
    const thing = this.things.find((item) => item.words === words.trim());
    return thing ? { shape: thing.shape, size: thing.size } : null;
  };

  /** これを頼む：同じ形の下書きから始める */
  private readonly ask = (thing: Thing): Act => {
    const { ask, notYet } = this.copy.room.shown;
    return { key: { label: ask, note: notYet, press: () => this.room.start(this.begin(thing.words, thing), 'flow') } };
  };

  private made(slug: (typeof MADE)[number]['slug']): Thing {
    const text = this.copy.room;
    const facts = MADE_FACTS[slug];
    const { name } = text.made.items[slug];
    const size = sizeText(facts.outer);
    let parts: readonly Part[] = [];
    const host: Host = {
      enter: () => void madeParts(slug).then((list) => (parts = list)),
      lines: () => ({ big: name, sub: size }),
      act: this.ask,
      state: () => size,
      facts: (): Facts => ({
        rows: [
          [text.shown.size, size],
          [text.shown.board, text.shown.boardSize(facts.board.w, facts.board.h, facts.board.layers)],
          [text.shown.parts, text.shown.count(facts.parts)],
        ],
        notes: [{ title: text.shown.about, text: text.made.note }],
      }),
      part: (ref) => {
        const part = parts.find(([mark]) => mark === ref);
        if (!part) return null;
        const kind = text.parts[part[1] as keyof typeof text.parts] ?? part[1];
        return part[2] ? `${kind} ${part[2]}` : kind;
      },
    };
    return makeThing({ path: `/made/${slug}`, words: text.shown.want(name), title: '', name, line: size, phase: 'shown', shape: madeShape(slug), size: facts.outer, host });
  }

  private product({ id, name, tagline, body, price_yen: price }: Product): Thing {
    const text = this.copy.room;
    const cost = price === null ? undefined : text.shown.guide(price);
    const host: Host = {
      lines: () => ({ big: name, sub: tagline ?? '' }),
      act: this.ask,
      state: () => tagline ?? '',
      facts: () => ({ rows: cost ? [[text.shown.price, cost]] : [], notes: body ? [{ title: text.shown.about, text: body }] : [] }),
    };
    return makeThing({ path: `/products/${id}`, words: text.shown.want(name), title: '', name, line: tagline ?? undefined, price: cost, yen: price ?? undefined, phase: 'shown', size: PRODUCT_BOX, host });
  }
}
