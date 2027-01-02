// 部屋の進行。今どの画面で、どの物を見ていて、何と言うか。
// React（components/room/）は screen を描くだけ、立体（theatre.ts）は言われた姿をとるだけ。どちらがなくても、ここは進む。

import type { Act, Idea, Lines, Phase, Reply, Say, Shape, Thing } from './thing';
import { feel } from './feel';
import { Library } from './library';
import type { Hand } from './power/live';
import { RulerControl } from './ruler';
import { fits, isHalf, plain, read, type Search, type Space } from './search';

export type ViewName = 'home' | 'mine' | 'find' | 'room';
/** 部屋への入り方。say：言った直後。flow：部屋の中で進んだ。soft：台の上から、そのまま。jump：途中から */
export type How = 'say' | 'flow' | 'soft' | 'jump';
export type Sheet = 'pay' | 'facts' | 'post' | 'show' | 'about';
/** 画面の中の四角（px） */
export type Rect = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

export interface Screen {
  view: ViewName;
  thing: Thing | null;
  phase: Phase | null;
  lines: Lines;
  /** 文を、動かさずに差しかえるか（つまみを動かしている間） */
  live: boolean;
  /** 話した言葉を、大きく見せているか */
  said: boolean;
  act: Act | null;
  say: Say | null;
  /** 欄に見せている例（部屋） */
  hint: number;
  /** はじめの画面で、欄に見せている例。まだ決まらない間は、空 */
  idea: string;
  /** 言葉が、欄から部屋の名前へ飛ぶ時の、元の場所 */
  fly: Rect | null;
  sheet: Sheet | null;
  news: { thing: Thing; text: string } | null;
  /** 見つける：今、真ん中にいる物 */
  found: Thing | null;
  /** 見つける：探したが、なかった */
  none: boolean;
  /** 見つける：探している物の名前を言ったか（広さや額だけでは、作る物が決まらない） */
  named: boolean;
  /** 見つける：棚に出ている物（探している時は、合う物だけ） */
  shown: readonly Thing[];
  /** 見つける：1つずつでなく、並べて見ているか */
  wall: boolean;
  /** その部屋の物が、見つからない */
  missing: boolean;
  /** 実物の大きさで見ているか */
  life: boolean;
  /** 部屋を暗くしているか */
  night: boolean;
  /** 電気が通っていて、手で動かせる所。通っていなければ、空 */
  hands: readonly Hand[];
  /** この部屋で、もう手で動かしたか */
  used: boolean;
  /** 初めて動かした、すぐ後か（中で何が動いているかを言う） */
  proof: boolean;
  /** 差した先の画面の、今の行（読み上げの人のため。目に見える方は、立体の画面） */
  typed: string;
  /** 今、続けて回した刻みの数（右が正）。回していなければ 0 */
  turned: number;
  /** 立体を出しているか（まだ読んでいない時と、出せない端末では false） */
  staged: boolean;
}

/** 探している物か。大きさの分からない物（形のない商品）は、置けるとは言わない */
function suits(thing: Thing, query: string, { words, space, yen }: Search): boolean {
  const text = plain(`${thing.name} ${thing.words} ${thing.line ?? ''} ${thing.maker ?? ''}`);
  // 「5cm の時計」という名前の物は、そのまま言えば見つかる
  if (words.length > 0 && text.includes(plain(query))) return true;
  if (space && !(thing.shape && fits(thing.size, space))) return false;
  if (yen !== null && !(thing.yen !== undefined && thing.yen <= yen)) return false;
  return words.every((word) => text.includes(word)) || [query, plain(query)].some((said) => thing.host.means?.(thing, said));
}

const QUIET: Lines = { big: '', sub: '' };
export const START: Screen = { view: 'home', thing: null, phase: null, lines: QUIET, live: false, said: false, act: null, say: null, hint: 0, idea: '', fly: null, sheet: null, news: null, found: null, none: false, named: false, shown: [], wall: false, missing: false, life: false, night: false, hands: [], used: false, proof: false, typed: '', turned: 0, staged: false };

/** 立体の側（theatre.ts）。まだ読んでいない時と、出せない端末では、ない */
export interface Theatre {
  show: (view: ViewName, last: { view: ViewName; thing: Thing | null }) => void;
  /** 今の段の姿になる。文を出してよくなるまでの秒を返す */
  pose: (thing: Thing, how: How, from: Rect | null) => number;
  /** その物の形を、もう読んだか */
  ready: (thing: Thing) => boolean;
  /** 浮かぶ形を替える。next は、その次に出る形（先に読んでおく） */
  idea: (shape: Shape, next: Shape) => void;
  dim: () => void;
  typed: (on: boolean) => void;
  attend: (on: boolean) => void;
  react: (thing: Thing, reply: Reply) => void;
  /** 大きさのつまみの値を、形に当てる */
  fit: (thing: Thing, value: number) => void;
  /** 台に並べる。from は、真ん中の物が、並んだ絵にいた時の、その場所。space は、探している置き場所の広さ */
  row: (things: readonly Thing[], at: number, from: Rect | null, space: Space | null) => void;
  pick: (index: number) => void;
  /** 台の真ん中の物が、並んだ絵の中の、自分の所へ飛んでいく */
  spread: (found: Thing | null) => void;
  openLid: () => void;
  /** 一覧の絵を、描き直す */
  repaint: () => void;
  /** その物の、できあがった姿を1枚描く（買う紙、出す紙）。形がまだなら、来てから描く */
  portrait: (thing: Thing, canvas: HTMLCanvasElement) => Promise<void>;
  /** 今の向きと、ひらき方と、部屋の明かりのまま、1枚撮る（人に見せる絵）。形を読めなければ、撮らない */
  shoot: (thing: Thing, canvas: HTMLCanvasElement, pixels: number) => Promise<void>;
  /** 実物の大きさで見せる（PC では、カードを横に置く） */
  life: (on: boolean) => void;
  night: (on: boolean) => void;
  /** 手で動かせる所を、1度押す。つまみを、刻みの数だけ回す（右が正） */
  press: (part: string) => void;
  turn: (part: string, clicks: number) => void;
}

/** 見本と本物で、違う所だけ */
export interface Kit {
  /** 言葉から、部屋を始める */
  begin: (words: string, like?: Thing) => Thing;
  /** 見つけるに並ぶ物 */
  market: () => readonly Thing[];
}

interface Entry {
  thing: Thing;
  how: How;
  from: Rect | null;
}

interface Timer {
  left: number;
  run: () => void;
  key?: string;
}

/** はじめの画面の例を、見せておく秒。その後、消え始めてから次が出るまで */
const IDEA_STAYS = 4.8;
const IDEA_GONE = 0.45;
const HINT_STAYS = 4;
/** 中で何が動いているかを言っておく秒 */
const PROOF_STAYS = 4.5;
/** 回すのをやめてから、回した数を見せておく秒 */
const TURNED_STAYS = 1.3;
/** 探す欄で、単位のまだない数の、続きを待つ秒 */
const HALF_WAITS = 0.7;
const NEWS_STAYS = 6.5;

const isCalm = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Room {
  readonly library = new Library();
  readonly ruler = new RulerControl();
  theatre: Theatre | null = null;
  /** 一覧の、絵を描く所（React の側が置く） */
  readonly tiles = new Map<Thing, HTMLCanvasElement>();
  /** はじめの画面の道。ログインしていない人には / */
  home = '/home';
  /** 道を変える（React の側が置く） */
  navigate: (path: string, replace?: boolean) => void = () => undefined;
  /** はじめの画面の物を押した（欄が置く） */
  onTake: (() => void) | null = null;
  /** 欄に、この言葉を入れる（欄が置く） */
  onFill: ((words: string) => void) | null = null;
  private kit: Kit | null = null;
  /** 出どころが決まる前に言った言葉 */
  private early: { words: string; from: Rect | null } | null = null;
  private current: Screen = START;
  private readonly listeners = new Set<() => void>();
  private timers: Timer[] = [];
  private entry: Entry | null = null;
  private from: ViewName = 'home';
  /** 見つけるの真ん中に、次に置く物 */
  private target: Thing | null = null;
  private text = '';
  private focused = false;
  private wait = 0;
  private gone = false;
  private query = '';
  private space: Space | null = null;
  /** 見つけるを、並べて見るか。部屋へ行って戻っても、そのまま */
  private wall = false;
  private seeking = '';
  /** 知らせを、あと何秒出しておくか */
  private bell = 0;
  /** この部屋で、明かりをどうするかを言ったか。言うまでは、物の光に合わせる */
  private told = false;
  /** はじめの画面の例と、今、見せている物 */
  private ideas: readonly Idea[] = [];
  private idea = 0;

  constructor() {
    this.ruler.onChange = (value, seen) => {
      const { thing } = this.current;
      if (!thing) return;
      thing.value = value;
      this.theatre?.fit(thing, seen);
      if (this.ruler.touched) this.set({ lines: thing.host.lines(thing), live: true });
    };
    // 決めた値を残す（読み直しても、ログインの画面へ行っても、続けられるように）
    this.ruler.onRest = () => this.library.changed();
  }

  // ---- React へ

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly snapshot = (): Screen => this.current;

  private set(part: Partial<Screen>): void {
    this.current = { ...this.current, ...part };
    for (const listener of [...this.listeners]) listener();
  }

  get thing(): Thing | null {
    return this.current.thing;
  }

  /** 見本か本物かが決まった */
  use(kit: Kit): void {
    this.kit = kit;
    const { early } = this;
    this.early = null;
    if (early) this.begin(early.words, early.from);
    else if (this.current.view === 'find') this.openFind(this.current.found);
  }

  /** 立体が、後から来た、いなくなった。来た時は、今の画面の姿にする */
  stand(theatre: Theatre | null): void {
    this.theatre = theatre;
    this.set({ staged: theatre !== null });
    const { view, thing, found } = this.current;
    if (!theatre) return;
    theatre.show(view, { view, thing: null });
    theatre.night(this.current.night);
    if (view === 'home') {
      this.float();
      if (this.text.trim() !== '') theatre.typed(true);
    } else if (view === 'find') this.line(found);
    else if (view === 'room' && thing) theatre.pose(thing, 'jump', null);
  }

  // ---- 画面を変える

  /** 道が変わった。path は、部屋の時だけ使う */
  show(view: ViewName, path: string): void {
    const { current } = this;
    const entry = this.entry;
    this.entry = null;
    if (view === 'room' && current.view === 'room' && current.thing?.path === path) return;
    const last = { view: current.view, thing: current.thing };
    const target = this.target ?? last.thing;
    this.target = null;
    if (view !== 'room') this.from = view;
    this.timers = [];
    this.ruler.stop();
    this.text = '';
    this.told = false;
    this.set({ ...START, staged: this.theatre !== null, view, wall: view === 'find' && this.wall, news: current.news, fly: entry?.how === 'say' ? entry.from : null });
    if (view === 'room') {
      this.seeking = path;
      const known = entry?.thing.path === path ? entry : null;
      const thing = known?.thing ?? this.library.find(path);
      if (thing) this.enter(thing, known?.how ?? 'jump', known?.from ?? null);
      else void this.search(path);
      return;
    }
    this.theatre?.show(view, last);
    if (view === 'home') this.startIdeas();
    if (view === 'find') this.openFind(target);
  }

  /** この部屋の物を、読みに行く */
  private async search(path: string): Promise<void> {
    const thing = await this.library.open(path).catch(() => null);
    if (this.current.view !== 'room' || this.current.thing || this.seeking !== path) return;
    if (thing) this.enter(thing, 'jump', null);
    else this.set({ missing: true });
  }

  private enter(thing: Thing, how: How, from: Rect | null): void {
    this.set({ thing, phase: thing.phase, missing: false, news: this.current.news?.thing === thing ? null : this.current.news });
    this.pose(how, from);
    thing.host.enter?.(thing, () => {
      if (this.current.thing === thing) this.refresh();
    });
  }

  /** その物の部屋へ行く。from は、押した絵の場所（そこから飛んでくる） */
  go(thing: Thing, how: How = 'jump', from: Rect | null = null): void {
    this.entry = { thing, how, from };
    this.navigate(thing.path);
  }

  /** 見つけるの真ん中に、この物を置いて見せる */
  display(thing: Thing): void {
    this.target = thing;
    this.navigate('/made');
  }

  /** 見つけるで、この言葉を探す */
  seek(words: string): void {
    this.onFill?.(words);
  }

  /** 見つけるの真ん中の物の部屋へ */
  visit(): void {
    const { found } = this.current;
    if (found) this.go(found, 'soft');
  }

  /** 部屋を出る */
  back(): void {
    const { thing } = this.current;
    const mine = thing && this.library.things.includes(thing);
    this.navigate(this.from === 'find' || (!mine && thing?.phase === 'shown') ? '/made' : mine ? '/requests' : this.home, true);
  }

  sheet(sheet: Sheet | null): void {
    this.set({ sheet });
  }

  /** 実物の大きさで見る、やめる */
  measure(on: boolean): void {
    if (this.current.life === on) return;
    feel('tick');
    this.set({ life: on });
    this.theatre?.life(on);
  }

  /** 部屋を暗くする、明るくする */
  private dusk(on: boolean): void {
    if (this.current.night === on) return;
    this.theatre?.night(on);
    this.set({ night: on });
    this.reword();
  }

  // ---- 電気の通った物：手で動かすと、中のプログラムが答える

  /** 手で動かせるようになった。電気を切ったら、空。again は、ふたを開けて閉めただけの時 */
  alive(hands: readonly Hand[], again = false): void {
    if (again) this.set({ hands });
    else if (hands.length > 0 || this.current.hands.length > 0) this.set({ hands, used: false, proof: false, typed: '', turned: 0 });
  }

  /** 手で動かした */
  used(): void {
    if (this.current.used) return;
    this.set({ used: true, proof: true });
    this.after(PROOF_STAYS, () => this.set({ proof: false }), 'proof');
  }

  /** つまみを回した。続けて回した分は、足して見せる */
  turned(clicks: number): void {
    this.used();
    this.set({ turned: this.current.turned + clicks });
    this.after(TURNED_STAYS, () => this.set({ turned: 0 }), 'turned');
  }

  /** 物の光が点いた、みな消えた。光が見えるように、部屋の明かりを落とす */
  shone(on: boolean): void {
    if (!this.told) this.dusk(on);
  }

  /** 差した先の画面に、字が打たれた */
  arrived(typed: string): void {
    if (typed !== this.current.typed) this.set({ typed });
  }

  press(part: string): void {
    this.theatre?.press(part);
  }

  turn(part: string, clicks: number): void {
    this.theatre?.turn(part, clicks);
  }

  /** 欄の例を、今の姿に合う言葉に替える（暗くした後は「朝にして」、黒くした後は「白くして」。いつでも戻せるように） */
  private reword(): void {
    const { thing } = this.current;
    this.wait = 0;
    if (thing) this.set({ say: thing.host.say?.(thing) ?? null });
  }

  // ---- 部屋の中の進み

  /** 今の段の姿になり、言う事と、出す物を決める */
  private pose(how: How, from: Rect | null = null): void {
    const { thing } = this.current;
    if (!thing) return;
    const { host, phase } = thing;
    this.timers = [];
    this.wait = 0;
    this.set({ proof: false, typed: '', turned: 0 });
    this.ruler.stop();
    this.measure(false);
    const wait = this.theatre?.pose(thing, how, from) ?? 0;
    const arrive = () => {
      const act = host.act?.(thing) ?? null;
      if (act?.ruler) this.ruler.start(act.ruler, thing.value, { wide: how === 'flow' && Boolean(act.ruler.goal), scale: window.matchMedia('(min-width:900px),(min-aspect-ratio:5/4)').matches ? 1.7 : 1 });
      this.set({ lines: host.lines(thing), act, say: host.say?.(thing) ?? null, hint: 0, live: false, said: false });
    };
    if (wait > 0) {
      this.set({ phase, lines: QUIET, act: null, say: null, live: false, said: false });
      this.after(wait, arrive);
    } else {
      this.set({ phase });
      arrive();
    }
  }

  /** 次の段へ進める */
  step(thing: Thing, phase: Phase): void {
    thing.phase = phase;
    thing.since = 0;
    this.library.changed();
    if (this.current.view === 'room' && this.current.thing === thing) {
      this.pose('flow');
      if (phase === 'ok') feel('real');
      else if (phase === 'lack') feel('lack');
      return;
    }
    const text = thing.host.news?.(thing);
    if (text) this.tell(thing, text);
  }

  /** 知らせを、少しの間だけ出す。押すと、その物の部屋へ行く */
  tell(thing: Thing, text: string): void {
    this.set({ news: { thing, text } });
    this.bell = NEWS_STAYS;
  }

  hush(): void {
    this.set({ news: null });
  }

  /** 箱のふたを開けた */
  openLid(): void {
    const { thing } = this.current;
    if (thing?.phase !== 'box') return;
    this.theatre?.openLid();
    feel('lid');
    this.step(thing, 'here');
  }

  /** ひらいた中の部品に触った。名前を言う */
  touched(ref: string): void {
    const name = this.current.thing?.host.part?.(ref);
    if (!name) return;
    feel('tick');
    this.whisper(name, 2.4);
  }

  /** 物のボタンを押した */
  pressed(): void {
    feel('press');
  }

  /** 今の物を、別の物に替えて続ける（ほかの人の物を買って、自分の物になった時） */
  become(thing: Thing): void {
    this.library.add(thing);
    this.set({ thing });
    this.navigate(thing.path, true);
    this.pose('flow');
  }

  /** 送って、本当の番号が付いた。部屋はそのままで、道だけを替える */
  rename(thing: Thing, path: string): void {
    thing.path = path;
    this.library.changed();
    if (this.current.thing === thing) this.navigate(path, true);
  }

  /** 中身が変わったので、今の段の文を出し直す（送れなかった、返事が来た） */
  refresh(): void {
    const { thing } = this.current;
    if (!thing) return;
    this.set({ lines: thing.host.lines(thing), act: thing.host.act?.(thing) ?? null, live: false, said: false });
  }

  /** 小さい文の所で、少しの間だけ言う */
  whisper(text: string, seconds = 2.6): void {
    const { thing } = this.current;
    if (!thing) return;
    this.set({ lines: { ...this.current.lines, sub: text }, said: thing.phase === 'here', live: false });
    this.after(seconds, () => this.set({ lines: thing.host.lines(thing), said: false }), 'whisper');
  }

  // ---- 言葉

  /** 欄に書いた（まだ送っていない）。drafting は、変換している途中か */
  type(text: string, drafting = false): void {
    const had = this.text.trim() !== '';
    this.text = text;
    const has = text.trim() !== '';
    if (this.current.view === 'home' && has !== had) this.theatre?.typed(has);
    if (this.current.view !== 'find') return;
    // 「5」は「5cm」の途中かもしれないので、少し待つ。続きが来なければ、そのまま探す
    if (isHalf(text)) this.after(HALF_WAITS, () => void (isHalf(this.text) && this.settle()), 'half');
    else this.filter(text.trim(), drafting);
  }

  /** 書いてある言葉で、今すぐ探す */
  settle(): Screen {
    this.filter(this.text.trim());
    return this.current;
  }

  attend(on: boolean): void {
    this.focused = on;
    if (this.current.view === 'room') this.theatre?.attend(on);
  }

  /** 言った。from は、欄の場所 */
  say(words: string, from: Rect | null): void {
    const { view, thing } = this.current;
    feel('say');
    if (view === 'home' || view === 'find' || thing?.phase === 'none') this.begin(words, from);
    else if (view === 'room') this.talk(words);
  }

  /** 言葉から、新しい部屋を始める */
  begin(words: string, from: Rect | null): void {
    if (!this.kit) {
      this.early = { words, from };
      return;
    }
    this.start(this.kit.begin(words), 'say', from);
  }

  /** 新しい物の部屋へ入る */
  start(thing: Thing, how: How, from: Rect | null = null): void {
    this.library.add(thing);
    this.go(thing, how, from);
  }

  /** はじめの画面に浮いている物を押した。欄に出ている例を、そのまま言う */
  take(): void {
    this.onTake?.();
  }

  private talk(words: string): void {
    const { thing } = this.current;
    const reply = thing?.host.hear?.(thing, words);
    if (!thing || !reply) return;
    if (reply.tone !== undefined) thing.tone = reply.tone;
    if (reply.pace !== undefined) thing.pace = reply.pace;
    if (reply.value !== undefined) thing.value = reply.value;
    this.theatre?.react(thing, reply);
    this.library.changed();
    if (reply.life) this.measure(!this.current.life);
    if (reply.night !== undefined) {
      this.told = true;
      this.dusk(reply.night);
    } else if (reply.tone !== undefined) this.reword();
    else this.nextHint();
    if (reply.offer) this.sheet('post');
    else if (reply.phase) this.step(thing, reply.phase);
    else this.whisper(reply.say ?? words, reply.seconds ?? (reply.say ? 3 : 1.5));
  }

  // ---- はじめの画面：例が、かわるがわる浮かぶ

  /** どの例を見せるかが決まった。言葉と形は、いっしょに現れる */
  suggest(ideas: readonly Idea[]): void {
    const { ideas: last } = this;
    if (ideas.length === last.length && ideas.every(({ words }, index) => words === last[index].words)) return;
    this.ideas = ideas;
    this.idea = 0;
    if (this.current.view === 'home') this.startIdeas();
  }

  private startIdeas(): void {
    this.wait = 0;
    this.gone = false;
    this.set({ idea: this.ideas[this.idea]?.words ?? '' });
    this.float();
  }

  private float(): void {
    const { ideas, idea } = this;
    if (ideas.length > 0) this.theatre?.idea(ideas[idea].shape, ideas[(idea + 1) % ideas.length].shape);
  }

  private tickIdeas(dt: number): void {
    if (this.text !== '' || this.focused || this.ideas.length < 2) return;
    this.wait += dt;
    if (this.wait > IDEA_STAYS && !this.gone) {
      this.gone = true;
      this.theatre?.dim();
    }
    if (this.wait < IDEA_STAYS + IDEA_GONE) return;
    this.idea = (this.idea + 1) % this.ideas.length;
    this.startIdeas();
  }

  private nextHint(): void {
    const count = this.current.say?.hints.length ?? 0;
    this.wait = 0;
    if (count > 1) this.set({ hint: (this.current.hint + 1) % count });
  }

  // ---- 見つける

  private openFind(back: Thing | null): void {
    this.query = '';
    this.space = null;
    const shown = this.kit?.market() ?? [];
    const at = Math.max(0, back ? shown.findIndex(({ shape, path }) => path === back.path || (shape && shape.key === back.shape?.key)) : Math.min(1, shown.length - 1));
    const found = shown[at] ?? null;
    this.set({ shown, found, none: false, named: false });
    this.line(found);
    // 棚が来る前に書いた言葉と、棚が替わる前の言葉で、もう一度絞る
    this.filter(this.text.trim());
  }

  /** 棚の物を、台に並べる。並べて見ている時は、絵の方に描く（一覧の絵が、自分で頼む） */
  private line(found: Thing | null, from: Rect | null = null): void {
    const { shown, wall } = this.current;
    if (wall) this.theatre?.repaint();
    else this.theatre?.row(shown, found ? shown.indexOf(found) : 0, from, this.space);
  }

  /** 並べて見る、1つずつに戻す */
  spread(on: boolean): void {
    if (this.wall === on) return;
    this.wall = on;
    feel('tick');
    const { found } = this.current;
    const from = (found && this.tiles.get(found)?.getBoundingClientRect()) ?? null;
    this.set({ wall: on });
    if (on) this.theatre?.spread(found);
    else this.line(found, from);
  }

  /** 棚の中身が変わった（読み終わった、見本を切りかえた） */
  restock(): void {
    if (this.current.view === 'find') this.openFind(this.current.found);
  }

  private filter(query: string, drafting = false): void {
    if (query === this.query) return;
    const search = read(query);
    const shown = (this.kit?.market() ?? []).filter((thing) => suits(thing, query, search));
    // 変換の途中の字では、「ない」と言わない
    if (drafting && shown.length === 0) return;
    this.query = query;
    this.space = search.space;
    const found = shown[0] ?? null;
    this.set({ shown, found, none: this.kit !== null && !found, named: search.words.length > 0 });
    this.line(found);
  }

  /** 台の真ん中に、この物が来た */
  center(index: number): void {
    const found = this.current.shown[index];
    if (!found || found === this.current.found) return;
    feel('tick');
    this.set({ found });
  }

  /** となりへ */
  move(by: number): void {
    const { found, shown, wall } = this.current;
    if (wall) return;
    const to = Math.min(shown.length - 1, Math.max(0, (found ? shown.indexOf(found) : 0) + by));
    if (this.theatre) this.theatre.pick(to);
    else this.center(to);
  }

  // ---- 時計

  tick(dt: number): void {
    const { view, thing } = this.current;
    for (const one of [...this.library.things]) {
      // 部屋にいる物は、形が見えてから進む
      if (one === thing && this.theatre && !this.theatre.ready(one)) continue;
      one.since += dt;
      const next = one.host.next?.(one);
      if (next) this.step(one, next);
    }
    for (const timer of this.timers) timer.left -= dt;
    const due = this.timers.filter(({ left }) => left <= 0);
    this.timers = this.timers.filter(({ left }) => left > 0);
    for (const { run } of due) run();
    if (this.bell > 0) {
      this.bell -= dt;
      if (this.bell <= 0) this.hush();
    }
    if (view === 'home') this.tickIdeas(dt);
    if (view === 'room' && thing) {
      const { spec } = this.ruler;
      if (spec && this.ruler.tick(dt, isCalm()) && spec.goal) {
        thing.value = spec.to;
        this.step(thing, 'ok');
      }
      if (this.text === '' && !this.focused && this.current.say) {
        this.wait += dt;
        if (this.wait > HINT_STAYS) this.nextHint();
      }
    }
  }

  private after(left: number, run: () => void, key?: string): void {
    if (key) this.timers = this.timers.filter((timer) => timer.key !== key);
    this.timers.push({ left, run, key });
  }
}

/** ブラウザに1つ。Worker は、形（START）だけを読む */
export const room = new Room();
