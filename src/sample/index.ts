// 見本。頼む、答え、値段、買う、作る、届く、話す、出品する、の流れを、本物と同じ画面で触れるようにする。
// 運営にだけ読ませる（運営の画面で、切れる）。どこにも送らず、お金も動かない。この端末にだけ残る。日本語だけ。

import { feel } from '../room/feel';
import type { Kit, Room } from '../room/room';
import { newId } from '../room/id';
import type { Source } from '../room/library';
import { isOrdered, makeThing, type Act, type Deed, type Facts, type Host, type Lines, type Offer, type Phase, type Reply, type Thing } from '../room/thing';
import { gather, type Extra, type Kind } from './kinds';

const STORE = 'ld-samples';
/** 頼んでから届くまでの日数と、途中の段の日 */
const ARRIVES = 14;
const LATER = 'この画面を閉じても処理を継続します。完了後に通知します。';
const CANNOT = 'この見本では対応していません。';
/** 出してから、だれかが買うまでの秒 */
const SELLS = 12;
const SHARE = '収益の配分は未定です。';
/** 欄にかわるがわる見せる言葉のうち、した後は反対になる物（いつでも戻せるように） */
const NIGHT = { on: '室内灯を消す', off: '室内灯を点ける' } as const;
const BLACK = { on: '黒に変更', off: '白に変更' } as const;
/** これより濃い色は、黒（thing.tone） */
const DARK = 0.5;

interface Step {
  /** この段にいる秒 */
  stays: number;
  next: Phase;
  big: string;
  /** 小さい文。数なら、頼んでからの日数 */
  sub: string | number;
}

const STEPS: Partial<Record<Phase, Step>> = {
  think: { stays: 2, next: 'shape', big: '要件を確認しています。', sub: LATER },
  shape: { stays: 2.2, next: 'check', big: '設計しています。', sub: LATER },
  check: { stays: 2.8, next: 'ok', big: '検証しています。', sub: LATER },
  parts: { stays: 3.4, next: 'build', big: '部品を調達しています。', sub: 2 },
  build: { stays: 2.6, next: 'test', big: '組み立てています。', sub: 8 },
  test: { stays: 3.4, next: 'ship', big: '動作を検査しています。', sub: 11 },
  ship: { stays: 2.9, next: 'box', big: '発送しました。', sub: 12 },
};

interface Note {
  /** 物の名前（kinds.ts）。答えられない頼みでは null */
  kind: string | null;
  /** 頼んだ日（ミリ秒） */
  born: number;
  /** 進まない（作っている途中で止めてある見本） */
  held: boolean;
}

/** この端末に残す形 */
interface Saved extends Note {
  path: string;
  words: string;
  phase: Phase;
  value: number;
  tone: number;
  pace: number;
}

/** 見つけるに出した物 */
export interface Post {
  path: string;
  kind: string;
  name: string;
  line: string;
  tone: number;
  /** 売れた数 */
  sold: number;
}

interface Store {
  things: Saved[];
  posts: Post[];
}

const DAY = 86_400_000;
const dayText = (time: number): string => {
  const day = new Date(time);
  return `${day.getMonth() + 1}月${day.getDate()}日`;
};
const yen = (price: number): string => `${price.toLocaleString('ja-JP')} 円`;
/** この端末に残っている文が、前の言い方なら、今の言い方に直す */
const renew = (kind: Kind | null, was: string, key: 'words' | 'name' | 'line'): string => (kind?.once?.includes(was) ? kind[key] : was);

function read(): Store | null {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? 'null') as Store | null;
  } catch {
    return null;
  }
}

export class Sample implements Source, Kit {
  private readonly room: Room;
  /** 見本が答えられない時に、本当に頼む側 */
  private readonly real: Kit;
  private readonly kinds: ReturnType<typeof gather>;
  private readonly notes = new WeakMap<Thing, Note>();
  private readonly shelf: Thing[];
  private posts: Post[];
  /** まだ公開していない例を、読めなかった時の、その続き。見せずに、残しておく */
  private readonly aside: Store = { things: [], posts: [] };

  constructor(room: Room, real: Kit, more?: Extra) {
    this.room = room;
    this.real = real;
    this.kinds = gather(more);
    const posts = read()?.posts ?? [];
    this.posts = posts.filter((post) => this.knows(post)).map((post) => {
      const kind = this.kinds.of(post.kind);
      return { ...post, name: renew(kind, post.name, 'name'), line: renew(kind, post.line, 'line') };
    });
    this.aside.posts = posts.filter((post) => !this.knows(post));
    this.shelf = [...this.posts.map((post) => this.shownOf(post)), ...this.kinds.row.map((name) => this.show(name))];
  }

  private knows({ kind }: { kind: string | null }): boolean {
    return kind === null || this.kinds.of(kind) !== null;
  }

  /** はじめから置いておく物：手元にあるキー、作っている途中の明かり */
  private seeds(): Saved[] {
    const now = Date.now();
    const seed = (kind: string, phase: Phase, days: number, held: boolean): Saved => ({ path: `/requests/${newId()}`, words: this.kinds.of(kind)?.words ?? '', kind, phase, born: now - days * DAY, held, value: 0, tone: 1, pace: 1 });
    return [seed('keypad', 'here', 23, false), seed('lamp', 'build', 8, true)];
  }

  // ---- 出どころ

  async load(): Promise<readonly Thing[]> {
    const saved = read()?.things ?? this.seeds();
    this.aside.things = saved.filter((one) => !this.knows(one));
    return saved
      .filter((one) => this.knows(one))
      .map(({ kind, born, held, words, ...part }) => this.make({ ...part, words: renew(kind === null ? null : this.kinds.of(kind), words, 'words') }, { kind, born, held }));
  }

  async open(path: string): Promise<Thing | null> {
    return this.shelf.find((thing) => thing.path === path) ?? null;
  }

  save(things: readonly Thing[]): void {
    const own = things.flatMap((thing): Saved[] => {
      const note = this.notes.get(thing);
      const { path, words, phase, value, tone, pace } = thing;
      return note ? [{ ...note, path, words, phase, value, tone, pace }] : [];
    });
    try {
      localStorage.setItem(STORE, JSON.stringify({ things: [...own, ...this.aside.things], posts: [...this.posts, ...this.aside.posts] } satisfies Store));
    } catch {
      // 残せないブラウザでは、読み直すと、はじめの見本に戻る
    }
  }

  // ---- 部屋の始まり

  begin(words: string): Thing {
    return this.make({ path: `/requests/${newId()}`, words, phase: 'think' }, { kind: this.kinds.find(words), born: Date.now(), held: false });
  }

  market(): readonly Thing[] {
    return this.shelf;
  }

  private make(part: Pick<Thing, 'path' | 'words' | 'phase'> & Partial<Thing>, note: Note): Thing {
    const kind = note.kind === null ? null : this.kinds.of(note.kind);
    const done = part.phase === 'ok' || isOrdered(part as Thing);
    const thing = makeThing({
      name: kind?.name ?? part.words,
      line: kind?.line,
      value: (done ? kind?.ruler?.to : kind?.ruler?.from) ?? 0,
      shape: kind?.shape ?? null,
      size: kind?.size ?? [60, 60, 60],
      sample: true,
      ...part,
      host: this.host,
    });
    this.notes.set(thing, note);
    return thing;
  }

  private noteOf(thing: Thing): Note {
    const note = this.notes.get(thing);
    if (!note) throw new Error('見本ではない');
    return note;
  }

  private kind(thing: Thing): Kind | null {
    const { kind } = this.noteOf(thing);
    return kind === null ? null : this.kinds.of(kind);
  }

  private arrival(thing: Thing): string {
    return dayText(this.noteOf(thing).born + ARRIVES * DAY);
  }

  // ---- 部屋に答える：自分の物

  private readonly host: Host = {
    lines: (thing) => this.lines(thing),
    act: (thing) => this.act(thing),
    say: (thing) => {
      const kind = this.kind(thing);
      if (!kind || (thing.phase !== 'ok' && thing.phase !== 'here')) return null;
      if (thing.phase === 'ok') return { label: '変更内容', hints: this.changes(thing, kind) };
      const talk = kind.talk.map((words) => (words === NIGHT.on && this.room.snapshot().night ? NIGHT.off : words));
      return { label: '製品への指示', hints: this.postOf(thing) ? talk : [...talk, '出品する'] };
    },
    hear: (thing, words) => this.hear(thing, words),
    next: (thing) => {
      const step = STEPS[thing.phase];
      if (!step || this.noteOf(thing).held || thing.since < step.stays) return null;
      if (thing.phase !== 'check') return step.next;
      const kind = this.kind(thing);
      if (!kind) return 'none';
      return kind.ruler ? 'lack' : 'ok';
    },
    news: (thing) => {
      const text: Partial<Record<Phase, string>> = { lack: '検証が完了しました', ok: '製作可能です', none: '判定できませんでした', box: '到着しました' };
      const said = text[thing.phase];
      return said ? `${thing.name}：${said}` : null;
    },
    state: (thing) => {
      const { phase } = thing;
      if (phase === 'here') return '納品済み';
      if (phase === 'box') return '到着済み、未開封';
      if (phase === 'lack') return '要確認';
      if (phase === 'ok') return '製作可能';
      if (phase === 'none') return '判定不可';
      return isOrdered(thing) ? `${this.arrival(thing)} 到着予定` : '設計中';
    },
    facts: (thing) => this.facts(thing),
    offer: (thing) => this.offer(thing),
    bill: (thing) => this.bill(thing, () => {
      const note = this.noteOf(thing);
      note.born = Date.now();
      this.room.step(thing, 'parts');
    }),
  };

  /** 作る前に変えられる事の例 */
  private changes({ tone }: Thing, { change }: Kind): readonly string[] {
    return change.map((words) => (words === BLACK.on && tone < DARK ? BLACK.off : words));
  }

  private lines(thing: Thing): Lines {
    const kind = this.kind(thing);
    const { phase } = thing;
    const step = STEPS[phase];
    if (step) {
      const { born, held } = this.noteOf(thing);
      if (held) return { big: step.big, sub: `${this.arrival(thing)} 到着予定` };
      return { big: step.big, sub: typeof step.sub === 'string' ? step.sub : dayText(born + step.sub * DAY) };
    }
    if (phase === 'none' || !kind) return { big: '現時点では判定できません。', sub: '担当者が内容を確認し、検討します。' };
    if (phase === 'lack') return kind.lack?.(thing.value) ?? { big: '', sub: '' };
    if (phase === 'ok') return { big: '製作可能です。', sub: kind.line };
    if (phase === 'box') return { big: '到着しました。', sub: '蓋を上へスライドして開封してください。' };
    return { big: '', sub: '' };
  }

  private act(thing: Thing): Act | null {
    const kind = this.kind(thing);
    const { phase } = thing;
    if (phase === 'none') return { key: { label: 'この内容で依頼', note: 'ここからは、実際の依頼として送信されます。', press: () => this.handOver(thing) } };
    if (phase === 'lack' && kind?.ruler) return { ruler: kind.ruler };
    if (phase === 'ok' && kind) return { key: { label: `${yen(kind.price)}で製作`, note: `${dayText(Date.now() + ARRIVES * DAY)} 到着予定`, press: () => this.room.sheet('pay') } };
    return null;
  }

  /** 見本では答えられない頼みを、本当に頼む方へ渡す */
  private handOver(thing: Thing): void {
    const draft = this.real.begin(thing.words);
    this.room.become(draft);
    this.room.library.remove(thing);
  }

  private hear(thing: Thing, words: string): Reply {
    const kind = this.kind(thing);
    if (!kind) return { say: CANNOT };
    const open = /中|内部|分解|ひら|開/.test(words);
    if (/夜|(電気|室内灯)を?(消|け)|部屋を?(暗|くら)/.test(words)) return { night: true };
    if (/朝|昼|(電気|室内灯)を?(つけ|付け|点)|部屋を?(明|あか)/.test(words)) return { night: false };
    if (/実物|実寸|原寸|本当の大きさ/.test(words)) return { life: true };
    if (thing.phase === 'here') {
      if (open) return { open: true };
      if (/黒|白|色|赤|青/.test(words)) return { say: '納品後に色を変更することはできません。' };
      if (/小さ|大き|小型|大型|寸法/.test(words)) return { say: '納品後に寸法を変更することはできません。' };
      if (/出して|出す|出品|売/.test(words)) return this.postOf(thing) ? { say: 'すでに出品しています。' } : { offer: true };
      const command = kind.commands.find(({ say }) => say.test(words));
      if (!command) return { say: CANNOT };
      return typeof command.reply === 'function' ? command.reply(words) : command.reply;
    }
    // まだ作る前：形も色も変えられる
    const tone = /黒/.test(words) ? 0.05 : /白/.test(words) ? 1 : undefined;
    if (tone !== undefined) return { tone, say: `${tone < DARK ? '黒' : '白'}に変更しました。価格は変わりません。`, seconds: 3.2 };
    if (open) return { open: true };
    // 物理が許さない所へは、行けない
    if (/小さ|小型/.test(words) && kind.ruler && /小さ|小型/.test(kind.words)) return { value: kind.ruler.from, phase: 'lack' };
    return { say: CANNOT };
  }

  private bill(thing: Thing, buy: () => void) {
    const kind = this.kind(thing);
    return {
      price: yen(kind?.price ?? 0),
      when: `${dayText(Date.now() + ARRIVES * DAY)} 到着予定`,
      rows: [
        ['配送先', '見本市 見本 1-2-3'],
        ['支払方法', '見本カード •••• 0000'],
      ] as const,
      key: '購入する',
      done: '購入しました',
      note: '見本です。決済は行われません。',
      buy,
    };
  }

  private facts(thing: Thing): Facts {
    const kind = this.kind(thing);
    const rows: [string, string][] = [];
    if (kind) {
      rows.push(...kind.facts.map(([label, value]): [string, string] => [label, value]), ['価格', yen(kind.price)]);
      if (thing.phase === 'here' || thing.phase === 'box') rows.push(['到着日', this.arrival(thing)]);
      else if (isOrdered(thing)) rows.push(['到着予定日', this.arrival(thing)]);
      else rows.push(['現在の到着予定日', dayText(Date.now() + ARRIVES * DAY)]);
    }
    const deeds: Deed[] = [];
    if (kind && thing.phase === 'here') {
      const post = this.postOf(thing);
      deeds.push({
        key: 'post',
        label: post ? '製品一覧で表示' : '出品する',
        run: () => {
          const shown = post && this.shelf.find(({ path }) => path === post.path);
          if (shown) this.room.display(shown);
          else this.room.sheet('post');
          return null;
        },
      });
    }
    deeds.push({
      key: 'remove',
      label: 'この見本を削除',
      run: () => {
        this.room.back();
        this.room.library.remove(thing);
        return null;
      },
    });
    return {
      rows,
      notes: kind
        ? [
            { title: '検証済み', text: kind.sure },
            { title: '未検証', text: kind.notYet },
          ]
        : [],
      deeds,
    };
  }

  // ---- 見つける：ほかの人の物を買う、自分の物を出す

  private show(name: string): Thing {
    const kind = this.kinds.of(name);
    if (!kind) throw new Error(`見本に ${name} はない`);
    const thing = makeThing({
      path: kind.path,
      words: kind.words,
      name: kind.name,
      line: kind.line,
      maker: kind.maker,
      price: yen(kind.price),
      yen: kind.price,
      phase: 'shown',
      shape: kind.shape,
      size: kind.size,
      value: kind.ruler?.to ?? 0,
      sample: true,
      host: this.seller,
    });
    this.notes.set(thing, { kind: name, born: Date.now(), held: true });
    return thing;
  }

  /** 見せている物：そのまま買える。買う前に、自分用に変えられる。自分が出した物は、売れた数だけを言う */
  private readonly seller: Host = {
    lines: (thing) => {
      const mine = this.minePost(thing);
      return { big: thing.name, sub: mine?.sold ? `販売数：${mine.sold} 個` : (thing.line ?? '') };
    },
    act: (thing) => (this.minePost(thing) ? null : { key: { label: `${thing.price ?? ''}で購入`, note: `${dayText(Date.now() + ARRIVES * DAY)} 到着予定`, press: () => this.room.sheet('pay') } }),
    means: (thing, words) => this.kind(thing)?.match.test(words) ?? false,
    say: (thing) => {
      const kind = this.kind(thing);
      return !kind || this.minePost(thing) ? null : { label: '変更内容', hints: this.changes(thing, kind) };
    },
    hear: (thing, words) => this.hear(thing, words),
    state: (thing) => thing.price ?? '',
    facts: (thing) => {
      const kind = this.kind(thing);
      const mine = this.minePost(thing);
      const notes = [
        { title: '検証済み', text: kind?.sure ?? '' },
        { title: '未検証', text: kind?.notYet ?? '' },
      ];
      if (!mine) return { rows: [...(kind?.facts ?? []), ['設計者', thing.maker ?? ''], ['価格', thing.price ?? '']], notes };
      return {
        rows: [...(kind?.facts ?? []), ['価格', thing.price ?? ''], ['販売数', `${mine.sold} 個`], ['収益の配分', '未定']],
        notes,
        deeds: [
          {
            key: 'unpost',
            label: '出品を取り下げる',
            run: () => {
              this.unpost(thing);
              return null;
            },
          },
        ],
      };
    },
    bill: (thing) =>
      this.bill(thing, () => {
        const { kind } = this.noteOf(thing);
        // 見せている物はそのまま残り、同じ物が1つ、自分の物になる
        this.room.become(this.make({ path: `/requests/${newId()}`, words: this.kind(thing)?.words ?? thing.words, phase: 'parts', value: thing.value, tone: thing.tone }, { kind, born: Date.now(), held: false }));
        thing.tone = 1;
      }),
  };

  private shownOf(post: Post): Thing {
    const thing = this.show(post.kind);
    const { shape } = thing;
    // 棚には、同じ形の物がもう1つあるので、別の役者にする
    return Object.assign(thing, { path: post.path, name: post.name, line: post.line, tone: post.tone, maker: 'お客様', shape: shape && { ...shape, key: `${shape.key}${post.path}` } });
  }

  /** 出した物の道（元の物の番号の、終わりの1字を変えた物） */
  private postPath({ path }: Thing): string {
    return path.replace(/.$/, (last) => (last === '0' ? '1' : '0'));
  }

  /** この物を出した記録 */
  private postOf(thing: Thing): Post | undefined {
    const path = this.postPath(thing);
    return this.posts.find((post) => post.path === path);
  }

  /** 見つけるの中の、自分が出した物の記録 */
  private minePost({ path }: Thing): Post | undefined {
    return this.posts.find((post) => post.path === path);
  }

  /** 見つけるに出した物 */
  get posted(): readonly Post[] {
    return this.posts;
  }

  /** 売れた数の合計 */
  get sold(): number {
    return this.posts.reduce((sum, { sold }) => sum + sold, 0);
  }

  private offer(thing: Thing): Offer {
    const kind = this.kind(thing);
    return {
      title: '製品の出品',
      name: { label: '名称', value: thing.name },
      line: { label: '概要', value: kind?.line ?? '' },
      price: yen(kind?.price ?? 0),
      share: SHARE,
      key: '出品する',
      done: '出品しました',
      note: '見本です。この端末の製品一覧にのみ表示されます。',
      post: (name, line) => this.room.display(this.post(thing, name, line)),
    };
  }

  /** 見つけるに出す */
  private post(thing: Thing, name: string, line: string): Thing {
    const { kind } = this.noteOf(thing);
    if (!kind) throw new Error('形のない物は出せない');
    const post: Post = { path: this.postPath(thing), kind, name, line, tone: thing.tone, sold: 0 };
    this.posts = [post, ...this.posts];
    const shown = this.shownOf(post);
    this.shelf.unshift(shown);
    this.room.library.changed();
    window.setTimeout(() => this.sell(post, shown), SELLS * 1000);
    return shown;
  }

  /** だれかが買った */
  private sell(post: Post, shown: Thing): void {
    if (!this.posts.includes(post)) return;
    post.sold += 1;
    this.room.library.changed();
    this.room.tell(shown, `見本利用者が「${post.name}」を購入しました`);
    feel('done');
    if (this.room.thing === shown) this.room.refresh();
  }

  private unpost(thing: Thing): void {
    this.posts = this.posts.filter(({ path }) => path !== thing.path);
    this.shelf.splice(this.shelf.indexOf(thing), 1);
    this.room.library.changed();
    this.room.back();
  }

}

let opened: Sample | null = null;

/** 見本を始める。1度だけ作り、あとは同じ物を返す（この端末の続きが、2つに割れないように） */
export function openSample(room: Room, real: Kit, more?: Extra): Sample {
  opened ??= new Sample(room, real, more);
  return opened;
}

export const openedSample = (): Sample | null => opened;
