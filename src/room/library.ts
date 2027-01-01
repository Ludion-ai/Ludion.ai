// わたしの物。見本の物（この端末にだけ残る）と、本当に頼んだ物（サーバー）を、1つの並びで持つ。

import type { Thing } from './thing';

/** 物の出どころ。見本、頼んだ物、作られた物、商品 */
export interface Source {
  /** 自分の物。新しい順。読めなかったら、投げる */
  load?: () => Promise<readonly Thing[]>;
  /** この道の物。自分の所になければ null */
  open?: (path: string) => Promise<Thing | null>;
  /** 中身が変わった。残す物があれば、残す */
  save?: (things: readonly Thing[]) => void;
}

export interface Shelf {
  things: readonly Thing[];
  state: 'idle' | 'loading' | 'ready' | 'failed';
}

export class Library {
  private shelf: Shelf = { things: [], state: 'idle' };
  private sources: readonly Source[] = [];
  private begin: () => void = () => undefined;
  /** 出どころが決まるまで */
  private readonly begun = new Promise<void>((done) => (this.begin = done));
  private loading: Promise<void> = Promise.resolve();
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly snapshot = (): Shelf => this.shelf;

  get things(): readonly Thing[] {
    return this.shelf.things;
  }

  /** 出どころを決めて、読み始める */
  use(sources: readonly Source[]): Promise<void> {
    this.sources = sources;
    this.loading = this.load(sources);
    this.begin();
    return this.loading;
  }

  /** もう一度読む */
  again(): void {
    void this.use([...this.sources]);
  }

  private async load(sources: readonly Source[]): Promise<void> {
    this.set({ things: [], state: 'loading' });
    const lists = await Promise.all(sources.map((source) => source.load?.().catch(() => null) ?? []));
    if (this.sources !== sources) return;
    // 読んでいる間に始めた物は、いちばん上に残す
    const fresh = this.shelf.things;
    const loaded = lists.flatMap((list) => list ?? []).filter(({ path }) => !fresh.some((thing) => thing.path === path));
    this.set({ things: [...fresh, ...loaded], state: lists.includes(null) ? 'failed' : 'ready' });
  }

  find(path: string): Thing | undefined {
    return this.shelf.things.find((thing) => thing.path === path);
  }

  /** この道の物。出どころが決まって、自分の物を読み終わるまで待つ */
  async open(path: string): Promise<Thing | null> {
    await this.begun;
    await this.loading;
    const own = this.find(path);
    if (own) return own;
    for (const source of this.sources) {
      const thing = await source.open?.(path);
      if (thing) return this.find(path) ?? thing;
    }
    return null;
  }

  /** いちばん上に置く。同じ道の物があれば、入れ替える */
  add(thing: Thing): void {
    this.set({ things: [thing, ...this.shelf.things.filter(({ path }) => path !== thing.path)] });
    this.save();
  }

  remove(...gone: readonly Thing[]): void {
    this.set({ things: this.shelf.things.filter((thing) => !gone.includes(thing)) });
    this.save();
  }

  /** 物の中身（段、色）が変わった */
  changed(): void {
    this.set({});
    this.save();
  }

  private save(): void {
    for (const source of this.sources) source.save?.(this.shelf.things);
  }

  private set(part: Partial<Shelf>): void {
    this.shelf = { ...this.shelf, ...part };
    for (const listener of [...this.listeners]) listener();
  }
}
