// 立体の側。台の上に、今の画面と、今の段の姿を出す。指で回す、寄る、押す、ふたを上げる、めくる、もここ。
// 物の種類は知らない。役者（stage/actor.ts）に、動きの名前を伝えるだけ。
// 中の回路とプログラムがある物は、部屋に置いている間、電気を通す（power/）。光るかどうかは、その電気だけが決める。

import { Hands } from './hands';
import { Power } from './power/power';
import { Terminal } from './power/terminal';
import type { How, Rect, Room, Theatre as Side, ViewName } from './room';
import type { Actor } from './stage/actor';
import { Blob } from './stage/blob';
import { Box } from './stage/box';
import { Card, CARD } from './stage/card';
import { Monitor } from './stage/monitor';
import { type Free, Nook, SQUARE } from './stage/nook';
import { clamp, Spring } from './stage/spring';
import { Stage } from './stage/stage';
import { isDark, onLamp } from './lamp';
import { pixelsPerMm } from './life';
import type { Space } from './search';
import { isOrdered, type Phase, type Reply, type Shape, type Thing } from './thing';

/** PC の形になる境（room.css と同じ） */
const WIDE = '(min-width:900px),(min-aspect-ratio:5/4)';
/** 見つける：台の写し方（mm、度） */
const TABLE = { el: 15, at: 31, narrow: 126, wide: 150 } as const;
/** となりの物との間（mm） */
const GAP = 14;
/** これより遠い物は、描かない（mm） */
const FAR = 330;
/** ふたを、これより上げて離すと、開く（mm） */
const LID_OPENS = 22;
/** 比べるカードとの間（mm） */
const CARD_GAP = 16;
/** 部屋の明かりを消した時の、夜の深さ。物の上の、小さい明かりは残る（全部を消すと 1） */
const DUSK = 0.55;
/** 電気を通す段：形が決まっていて、そのまま見える */
const POWERED: readonly Phase[] = ['ok', 'test', 'here', 'shown'];
/** 電気を通すまでの秒（本物になりきるまで、台に立つまで、箱が消えるまで、ほかの物が離れるまで） */
const PLUGGED = { ok: 1.2, test: 0.3, here: 1.8, soft: 0.7 } as const;
/** この明るさから、光っていると見る。点滅している間は、消えている時も、光っていると見る（秒） */
const SHINES = { from: 0.15, stays: 0.7 } as const;
/** マウスが画面のふちにある時に、見る人の頭が動く分（度） */
const LEAN = { side: 7, up: 3.5 } as const;

/** 向きの差を、近い方の回り方に直す（-180〜180 度） */
const near = (turn: number): number => turn - Math.round(turn / (Math.PI * 2)) * Math.PI * 2;

const halfOf = ({ size }: Thing): number => Math.max(size[0], size[1]) * 0.62;

/** 置く場所の箱に、そろえた向き。箱に入る向きのうち、いつもの向きにいちばん近い物 */
function squared(usual: number, { size: [width, depth] }: Thing, [w, d]: Space): number {
  const ways = [0, 1, 2, 3].filter((quarter) => (quarter % 2 ? depth <= w && width <= d : width <= w && depth <= d));
  const turns = ways.map((quarter) => near(SQUARE + (quarter * Math.PI) / 2 - usual));
  return usual + (turns.sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? 0);
}

/** 白い箱で見せる物：届いた箱、送った物、形のない商品 */
const isBoxed = ({ phase, shape }: Thing): boolean => phase === 'box' || phase === 'sent' || (phase === 'shown' && !shape);

/** 絵の点の数（画面の細かさに合わせる） */
const sharpness = (canvas: HTMLCanvasElement): number => Math.round(Math.min(640, canvas.clientWidth * Math.min(3, window.devicePixelRatio)) || 320);

function copyTo(canvas: HTMLCanvasElement, picture: HTMLCanvasElement): void {
  canvas.width = picture.width;
  canvas.height = picture.height;
  canvas.getContext('2d')?.drawImage(picture, 0, 0);
}

interface Grab {
  x: number;
  y: number;
  lastX: number;
  lastTime: number;
  speed: number;
  yaw: number;
  tilt: number;
  row: number;
  lift: number;
  moved: boolean;
}

export class Theatre implements Side {
  private readonly room: Room;
  private readonly stage: Stage;
  private readonly canvas: HTMLCanvasElement;
  /** 物を置く四角（CSS が決める。.room-spot） */
  private readonly place: HTMLElement;
  private readonly wide = window.matchMedia(WIDE);
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly blob = new Blob();
  private readonly box = new Box();
  private readonly card = new Card();
  private readonly nook = new Nook();
  private readonly monitor = new Monitor();
  private readonly cast = new Map<string, Actor | null>();
  private readonly loading = new Map<string, Promise<Actor | null>>();
  private readonly boxes = new Map<string, Box>();

  private view: ViewName | null = null;
  private thing: Thing | null = null;
  private timers: { left: number; run: () => void }[] = [];
  private spot = { cx: 0, cy: 0, s: 1 };
  private free: Free = { up: 0.5, down: 0.5 };
  /** 手で変えた、見る高さ（度）と、寄り */
  private readonly tilt = new Spring(0, 90, 19);
  private readonly near = new Spring(1, 120, 20);
  /** 箱が、画面の外へ滑る */
  private readonly slide = new Spring(0, 42, 12);
  /** 実物の大きさで見ている時の、1mm の幅（px）。ふだんは 0 */
  private scale = 0;
  /** 比べるカードが、横に来る（0〜1） */
  private readonly beside = new Spring(0, 46, 12);
  /** 一覧の絵の所から飛んでくる、飛んでいく間は、写し方を決めない */
  private flying = false;

  /** はじめの画面に、今、浮かんでいる形 */
  private ideaShape: Shape | null = null;
  private ideaTurn = {};
  private typing = false;

  private readonly rowX = new Spring(0, 120, 21);
  private readonly rowGap = new Spring(1, 60, 15);
  /** 部屋で回した向きが、台の正面へ戻る */
  private readonly rowTurn = new Spring(0, 60, 15);
  /** 探している置き場所の広さ。物が、その箱の向きにそろう分（0〜1） */
  private space: Space | null = null;
  private readonly rowSquare = new Spring(0, 60, 15);
  private line: readonly Thing[] = [];
  private places: number[] = [];
  private rowAt = -1;
  private leaving = false;
  /** 部屋から、そのまま台へ戻ってきた物 */
  private arriving: Actor | null = null;

  private painting = 0;
  private homing: Thing | null = null;
  /** 今、台から、並んだ絵へ移る所か */
  private spreading = false;

  private grab: Grab | null = null;
  private readonly fingers = new Map<number, { x: number; y: number }>();
  private pinch: { gap: number; near: number } | null = null;
  private glanceOff = 0;

  /** 今、電気を通している物（通すたびに、新しい札）と、その電気、それを動かす手 */
  private plugged: { thing: Thing } | null = null;
  private power: Power | null = null;
  private hands: Hands | null = null;
  /** 差した先の、文字の画面。字を送る物だと気づくまでは、ない */
  private terminal: Terminal | null = null;
  /** その画面が、物の後ろに来ている分（0〜1） */
  private readonly desk = new Spring(0, 42, 12);
  /** 物が、あと何秒、光っていると見るか */
  private shining = 0;
  private hovered = 0;

  /** 買う紙と出す紙の絵に、今、出す物 */
  private readonly sitters = new WeakMap<HTMLCanvasElement, Thing>();

  /** この部屋だけ、全部の明かりを消しているか */
  private out = false;
  private readonly leaveLamp: () => void;

  constructor(room: Room, canvas: HTMLCanvasElement, place: HTMLElement) {
    this.room = room;
    this.canvas = canvas;
    this.place = place;
    this.stage = new Stage(canvas);
    this.stage.onTick = (dt) => this.tick(dt);
    this.stage.onSize = () => this.fitToPage();
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.up);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    window.addEventListener('pointermove', this.peek);
    document.documentElement.addEventListener('pointerleave', this.unpeek);
    this.light(true);
    this.leaveLamp = onLamp(() => {
      this.light();
      this.repaint();
    });
    void this.stage.warm(this.blob).catch(() => undefined);
    void this.stage.warm(this.box).catch(() => undefined);
    void this.stage.warm(this.monitor).catch(() => undefined);
    room.stand(this);
  }

  dispose(): void {
    const { canvas } = this;
    canvas.removeEventListener('pointerdown', this.down);
    canvas.removeEventListener('pointermove', this.move);
    canvas.removeEventListener('pointerup', this.up);
    canvas.removeEventListener('pointercancel', this.up);
    canvas.removeEventListener('wheel', this.wheel);
    window.removeEventListener('pointermove', this.peek);
    document.documentElement.removeEventListener('pointerleave', this.unpeek);
    this.unplug();
    if (this.room.theatre === this) this.room.stand(null);
    this.leaveLamp();
    this.stage.dispose();
  }

  // ---- 役者

  /** その形の役者。読めなければ null（しずくで代わりをする） */
  private load(shape: Shape): Promise<Actor | null> {
    let found = this.loading.get(shape.key);
    if (!found) {
      found = shape
        .load()
        .then(async (actor) => {
          actor.wired = shape.inside !== undefined;
          await this.stage.warm(actor).catch(() => undefined);
          return actor;
        })
        .catch((error: unknown) => {
          console.error(`形 ${shape.key} を読めなかった`, error);
          return null;
        })
        .then((actor) => {
          this.cast.set(shape.key, actor);
          return actor;
        });
      this.loading.set(shape.key, found);
    }
    return found;
  }

  /** その物の役者。まだなら、読んで待つ */
  private async summon({ shape }: Thing): Promise<Actor> {
    return (shape && (await this.load(shape))) ?? this.blob;
  }

  /** 台に立つ役者。まだ読んでいなければ null */
  private actorOf({ shape }: Thing): Actor | null {
    if (!shape) return this.blob;
    return this.cast.has(shape.key) ? (this.cast.get(shape.key) ?? this.blob) : null;
  }

  ready(thing: Thing): boolean {
    return !thing.shape || this.cast.has(thing.shape.key);
  }

  /** その物の、まっさらな姿 */
  private reset(thing: Thing, actor: Actor): void {
    actor.reset(thing);
    if (actor === this.blob) this.blob.become(thing.words, true);
  }

  // ---- 画面のどこに

  private fitToPage(): void {
    this.measure();
    if (!this.view) return;
    this.stage.frame(this.spot, true);
    this.look(true);
  }

  /** 画面が変わった後に、置き場を読み直す（CSS が替わった後） */
  private measure(): void {
    const rect = this.place.getBoundingClientRect();
    const s = Math.max(1, Math.min(rect.width, rect.height));
    this.spot = { cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2, s };
    const { paddingTop, paddingBottom } = getComputedStyle(this.place);
    this.free = { up: 0.5 - parseFloat(paddingTop) / s, down: 0.5 - parseFloat(paddingBottom) / s };
  }

  /** 部屋で、写し方を決める役者。形が見えてくるまでは、しずくに合わせる（小さい物の時に、しずくが画面からはみ出さないように） */
  private lead(): Actor | null {
    const { stage, blob, box, thing } = this;
    if (stage.actors.has(box)) return box;
    if (stage.actors.has(blob) && blob.fade.to > 0) return blob;
    return thing && this.actorOf(thing);
  }

  /** 今の姿が、ちょうど入るように写す */
  private look(jump = false): void {
    if (this.flying) return;
    if (this.view === 'room') {
      const lead = this.lead();
      if (!lead) return;
      const { el: low, span, at } = this.desk.to ? this.monitor.both(lead.framing().el, this.free) : lead.framing();
      // 寝ているカードは、少し上から見る
      const el = this.beside.to ? Math.max(low, 27) : low;
      this.stage.frame({ ...this.spot, el: clamp(el + this.tilt.x, 4, 84), span: (this.beside.to ? this.sideBySide(el) : this.scale ? this.lifeSpan(el) : span) / this.near.x, at }, jump);
    } else if (this.view === 'home') {
      const actor = this.typing ? this.blob : this.ideaActor();
      if (!actor) return;
      const { el, span, at } = actor.view;
      this.stage.frame({ ...this.spot, el, span: span * 1.04, at }, jump);
    } else if (this.view === 'find') {
      const { span, at } = this.nook.lens({ span: this.wide.matches ? TABLE.wide : TABLE.narrow, at: TABLE.at }, this.free);
      this.stage.frame({ ...this.spot, el: TABLE.el, span: span / this.near.x, at }, jump);
    }
  }

  /** 実物の大きさに写る広さ（mm）。手前のふちと真ん中の、間の面で合わせる */
  private lifeSpan(el: number): number {
    const span = this.spot.s / this.scale;
    const [, depth] = this.thing?.size ?? [0, 0];
    return span + (depth / 2) * Math.cos((el * Math.PI) / 180) * 0.15;
  }

  /** 物とカードが、両方入る広さ（mm） */
  private sideBySide(el: number): number {
    const [width, depth] = this.thing?.size ?? [0, 0];
    return (Math.hypot(width, depth) + CARD_GAP + CARD.width) * (1.3 + el * 0.002);
  }

  /** 実物の大きさで見る、やめる */
  life(on: boolean): void {
    this.near.set(1);
    this.tilt.set(0);
    this.unpeek();
    const scale = on ? pixelsPerMm() : 0;
    this.scale = scale;
    if (on && !scale) {
      this.stage.add(this.card);
      this.card.yaw.set(-0.1, true);
    }
    this.beside.set(on && !scale ? 1 : 0);
  }

  night(on: boolean): void {
    this.out = on;
    this.light();
  }

  /** 明かりの、今の暗さに合わせる */
  private light(jump = false): void {
    this.stage.still = isDark() ? DUSK : 0;
    this.stage.night.set(this.out ? 1 : this.stage.still, jump);
  }

  private after(left: number, run: () => void): void {
    this.timers.push({ left, run });
  }

  // ---- 画面を変える

  show(view: ViewName, last: { view: ViewName; thing: Thing | null }): void {
    this.view = view;
    const from = view === 'find' && !this.tiled && last.view === 'room' && last.thing ? this.actorOf(last.thing) : null;
    this.arriving = from && this.stage.actors.has(from) ? from : null;
    this.clear();
    this.thing = null;
    this.measure();
    if (this.tiled) {
      this.homing = last.thing;
      // 部屋にいた物は、自分の絵の所へ戻るまで、台に残す
      if (!last.thing) this.stage.put();
      this.repaint();
    } else if (view === 'home') this.stage.put();
  }

  private clear(): void {
    this.unplug();
    this.timers = [];
    this.grab = null;
    this.pinch = null;
    this.flying = false;
    this.leaving = false;
    this.homing = null;
    this.spreading = false;
    this.typing = false;
    this.slide.set(0, true);
    this.tilt.set(0, true);
    this.near.set(1, true);
    this.rowGap.set(1, true);
    this.scale = 0;
    this.beside.set(0, true);
    this.stage.remove(this.card);
    this.desk.set(0, true);
    this.stage.remove(this.monitor);
    this.nook.hold(null, true);
    this.night(false);
    for (const actor of this.stage.actors) {
      actor.group.visible = true;
      actor.group.position.x = 0;
    }
  }

  // ---- はじめの画面

  private ideaActor(): Actor | null {
    return this.ideaShape && (this.cast.get(this.ideaShape.key) ?? null);
  }

  idea(shape: Shape, next: Shape): void {
    this.ideaShape = shape;
    const turn = {};
    this.ideaTurn = turn;
    void this.load(shape).then((actor) => {
      if (this.view !== 'home' || this.ideaTurn !== turn) return;
      void this.load(next);
      if (!actor) return;
      actor.reset();
      this.stage.put(actor, this.blob);
      actor.fade.set(0, true);
      actor.fade.set(this.typing ? 0 : 1);
      this.blob.fade.set(this.typing ? 1 : 0, true);
      this.look(true);
    });
  }

  dim(): void {
    this.ideaActor()?.fade.set(0);
  }

  typed(on: boolean): void {
    this.typing = on;
    if (this.view !== 'home') return;
    if (!this.stage.actors.has(this.blob)) {
      this.stage.add(this.blob);
      this.blob.fade.set(0, true);
    }
    this.blob.fade.set(on ? 1 : 0);
    this.ideaActor()?.fade.set(on ? 0 : 1);
    this.look();
  }

  // ---- 部屋

  pose(thing: Thing, how: How, from: Rect | null): number {
    const entering = this.view !== 'room' || this.thing !== thing;
    const row = this.view === 'find' && how === 'soft';
    if (entering) {
      const keep = this.rowGap.to;
      if (!row) this.clear();
      else {
        this.timers = [];
        this.grab = null;
        this.near.set(1);
        this.rowGap.to = keep;
      }
      this.view = 'room';
      this.thing = thing;
      this.measure();
    } else this.timers = [];
    const actor = this.actorOf(thing);
    if (!actor && thing.shape) {
      void this.load(thing.shape).then(() => {
        if (this.view === 'room' && this.thing === thing) this.pose(thing, how === 'say' ? 'say' : 'jump', from);
      });
      if (how !== 'say') {
        this.stage.put();
        return 0;
      }
    }
    if (row && actor) this.leaveRow(actor);
    const wait = this.stand(thing, actor ?? this.blob, how);
    if (!actor || !POWERED.includes(thing.phase)) this.unplug();
    else if (how === 'jump') this.plug(thing, actor);
    else this.after(how === 'flow' ? (PLUGGED[thing.phase as keyof typeof PLUGGED] ?? 0) : PLUGGED.soft, () => this.plug(thing, actor));
    if (from && how === 'jump') this.flyFrom(from);
    else this.look(how === 'jump');
    return wait;
  }

  /** 一覧の絵の所から、部屋の真ん中へ */
  private flyFrom(rect: Rect): void {
    this.look(true);
    this.stage.frame({ cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2, s: rect.width }, true);
    this.look();
  }

  /** 段ごとの姿。文を出してよくなるまでの秒を返す */
  private stand(thing: Thing, actor: Actor, how: How): number {
    const { stage, blob, box } = this;
    const jump = how === 'jump';
    const flow = how === 'flow';
    const plain = actor === blob;
    const { phase } = thing;
    if (jump) {
      this.reset(thing, actor);
      stage.put(actor);
    }
    const alone = () => {
      if (!this.leaving) stage.put(actor);
    };

    switch (phase) {
      case 'draft':
      case 'think': {
        // はじめの画面に浮いていた物と同じなら、それがそのまま残る
        const known = !plain && stage.actors.has(actor) && actor.fade.to > 0;
        if (plain || !known) {
          blob.become(thing.words, jump);
          if (!stage.actors.has(blob)) blob.fade.set(0, true);
          stage.add(blob);
          blob.setSolid(false, { jump: true });
          for (const other of stage.actors) other.fade.set(other === blob ? 1 : 0);
        } else {
          if (actor.solid) actor.setSolid(false);
          actor.fade.set(phase === 'think' ? 0.42 : 1, jump);
          if (stage.actors.has(blob)) blob.fade.set(0);
        }
        return 0;
      }
      case 'asked':
        alone();
        actor.fade.set(1);
        if (flow) actor.scan();
        return 0;
      case 'shape':
        if (plain) {
          alone();
          actor.fade.set(1, jump);
          actor.scan(3);
          return 0;
        }
        if (!stage.actors.has(actor) || actor.fade.to === 0) {
          this.reset(thing, actor);
          stage.put(actor, blob);
          actor.fade.set(0, true);
          this.look(true);
        }
        actor.fade.set(1);
        blob.fade.set(0);
        return 0;
      case 'check':
        alone();
        actor.scan(1);
        return 0;
      case 'none':
        blob.become(thing.words, jump);
        stage.put(blob);
        blob.fade.set(0.55);
        return 0;
      case 'lack':
        alone();
        if (flow && actor.solid) actor.setSolid(false);
        actor.glow(false);
        actor.open.set(0);
        actor.fade.set(1);
        actor.fit(thing.value);
        actor.lack(true, jump);
        return 0;
      case 'ok':
        alone();
        actor.fade.set(1);
        actor.fit(thing.value);
        actor.lack(false, jump);
        if (flow && !actor.solid) {
          actor.setSolid(true);
          this.after(1.15, () => actor.glow(true));
          return 1.35;
        }
        if (!actor.solid) actor.setSolid(true, { jump: true });
        actor.glow(true, jump);
        return 0;
      case 'parts':
        alone();
        actor.glow(false);
        actor.hinge(16, 7.6).set(1, jump);
        if (jump) actor.setSolid(true, { jump: true });
        else {
          actor.setSolid(false);
          this.after(0.75, () => actor.setSolid(true, { length: 2.1 }));
        }
        return 0;
      case 'build':
        alone();
        if (!actor.solid) actor.setSolid(true, { jump: true });
        actor.hinge(9, 5.6).set(0, jump);
        return 0;
      case 'test':
        alone();
        actor.setSolid(true, { jump: true });
        actor.open.set(0);
        actor.yaw.set(actor.view.yaw);
        actor.glow(true);
        this.after(0.35, () => actor.play('test'));
        return 0;
      case 'ship':
        actor.setSolid(true, { jump: true });
        box.hold(thing.size);
        box.close();
        box.yaw.set(actor.view.yaw, true);
        box.sink.set(1, true);
        box.sink.set(0);
        box.lift.k = 34;
        box.lift.c = 11;
        box.lift.set(jump ? 0 : 190, true);
        stage.put(actor, box);
        this.after(0.35, () => {
          actor.play('rest');
          actor.glow(false);
          box.lift.set(0);
        });
        this.after(1.9, () => this.slide.set(420));
        return 0;
      case 'box':
        actor.setSolid(true, { jump: true });
        actor.glow(false, true);
        box.hold(thing.size);
        box.close();
        box.yaw.set(-0.32, true);
        actor.yaw.set(-0.32, true);
        box.lift.k = 70;
        box.lift.c = 15;
        stage.put(actor, box);
        this.slide.set(jump ? 0 : -380, true);
        this.slide.set(0);
        return 0;
      case 'here':
        actor.setSolid(true, { jump: true });
        if (!flow) {
          alone();
          actor.glow(true, true);
          actor.play('live');
          return 0;
        }
        stage.put(actor, box);
        this.after(0.5, () => actor.glow(true));
        this.after(0.75, () => box.sink.set(1));
        this.after(0.9, () => actor.play('hello'));
        this.after(1.7, () => {
          stage.put(actor);
          actor.group.position.set(0, 0, 0);
        });
        return 0;
      case 'work':
        alone();
        actor.fade.set(1);
        actor.half(0.5);
        return 0;
      case 'sent':
      case 'shown':
        if (phase === 'sent' || plain) {
          box.hold(thing.size);
          box.close();
          stage.put(box);
          return 0;
        }
        alone();
        actor.setSolid(true, { jump: true });
        actor.fade.set(1);
        actor.glow(true, jump);
        return 0;
    }
  }

  // ---- 電気

  /** 電気を通す。起きたら、部屋に知らせる */
  private plug(thing: Thing, actor: Actor): void {
    const read = thing.shape?.inside;
    if (!read || this.plugged?.thing === thing) return;
    this.unplug();
    const mine = (this.plugged = { thing });
    read()
      .then((inside) => {
        // 読んでいる間に、ほかの物へ移ったか、1度切って、差し直した
        if (this.plugged !== mine) return;
        const power = new Power(inside, {
          ready: () => {
            // 組み立てた物は、だれかが触る前に、動かせる所を、全部試す
            if (thing.phase === 'test') this.hands?.trial();
            else this.room.alive(actor.open.to > 0.5 ? [] : inside.hands);
          },
          glow: (part, level) => {
            actor.lit(part, level);
            this.stage.dirty = true;
          },
          joined: () => {
            this.terminal = new Terminal();
            this.monitor.attach(this.terminal, thing.size);
          },
          stroke: (stroke) => {
            this.terminal?.hear(stroke);
            this.room.arrived(this.terminal?.rows.at(-1) ?? '');
          },
        });
        this.power = power;
        this.hands = new Hands(this.stage, actor, power, { pushed: () => this.room.used(), turned: (clicks) => this.room.turned(clicks) });
      })
      .catch((error: unknown) => console.error('中身を動かせない', error));
  }

  private unplug(): void {
    this.plugged = null;
    if (!this.power) return;
    this.power.end();
    this.power = null;
    this.hands = null;
    this.terminal = null;
    this.shining = 0;
    this.canvas.style.cursor = '';
    this.room.alive([]);
    this.room.shone(false);
  }

  press(part: string): void {
    this.hands?.tap(part);
  }

  turn(part: string, clicks: number): void {
    this.hands?.step(part, clicks);
  }

  /** 光っている間は、部屋の明かりを落とす */
  private watch(dt: number): void {
    if (!this.power) return;
    this.shining = this.power.brightest > SHINES.from ? SHINES.stays : Math.max(0, this.shining - dt);
    this.room.shone(this.shining > 0);
  }

  /** 字が届く物の後ろに、差した先の画面が来る。ふたを開けている間と、大きさを比べている間は、どく */
  private raise(actor: Actor): void {
    const { desk, monitor, stage } = this;
    desk.set(this.terminal && !this.scale && !this.beside.to && actor.open.to <= 0.5 ? 1 : 0);
    if (desk.to === 0 && desk.x < 0.01) {
      stage.remove(monitor);
      return;
    }
    stage.add(monitor);
    monitor.place(desk.x, this.power?.port ? actor.socket(this.power.port) : null);
  }

  /** マウスが、動かせる所の上にあるか */
  private hover(event: PointerEvent): void {
    if (!this.hands || event.pointerType !== 'mouse' || event.buttons !== 0 || event.timeStamp - this.hovered < 60) return;
    this.hovered = event.timeStamp;
    this.canvas.style.cursor = this.hands.under(event.clientX, event.clientY, 'mouse') ? 'pointer' : '';
  }

  react(thing: Thing, reply: Reply): void {
    const actor = this.actorOf(thing);
    if (!actor) return;
    if (reply.tone !== undefined) actor.toneTo.setScalar(reply.tone);
    if (reply.pace !== undefined) actor.pace = reply.pace;
    if (reply.glow !== undefined) actor.glow(reply.glow);
    if (reply.open) this.turnInsideOut(actor);
    if (!reply.play) return;
    if (actor.open.to > 0.5) this.lid(actor, false);
    const { play } = reply;
    this.after(reply.pace === undefined ? 0 : 0.3, () => actor.play(play));
  }

  /** ふたを上げる、下ろす。上げている間は、手で動かせない */
  private lid(actor: Actor, open: boolean): void {
    actor.hinge().set(open ? 1 : 0);
    if (this.power) this.room.alive(open ? [] : this.power.hands, true);
  }

  /** ひらく、とじる */
  private turnInsideOut(actor: Actor): void {
    const open = actor.open.to <= 0.5;
    this.lid(actor, open);
    if (open) actor.play('rest');
    else if (this.thing?.phase === 'here') actor.play('live');
  }

  fit(thing: Thing, value: number): void {
    this.actorOf(thing)?.fit(value);
    this.stage.dirty = true;
  }

  attend(on: boolean): void {
    if (this.thing?.phase === 'here') this.actorOf(this.thing)?.attend(on);
  }

  openLid(): void {
    const { box, thing } = this;
    if (thing?.phase !== 'box') return;
    box.lift.k = 26;
    box.lift.c = 9;
    box.lift.set(260);
  }

  // ---- 一覧の絵：手元にある物は本物、作っている物は半分、まだの物は透けている

  /** 絵の一覧を出している画面か（わたしの物、並べて見ている時の 見つける） */
  private get tiled(): boolean {
    return this.view === 'mine' || (this.view === 'find' && this.room.snapshot().wall);
  }

  spread(found: Thing | null): void {
    const lead = found && this.rowActor(found);
    const here = lead !== null && this.stage.actors.has(lead);
    this.stage.put(...(here ? [lead] : []));
    this.clear();
    this.spreading = here;
    this.homing = here ? found : null;
    this.repaint();
  }

  /** 手を出していない時の、その物の姿 */
  private still(thing: Thing, actor: Actor): void {
    this.reset(thing, actor);
    const { phase } = thing;
    if (phase === 'here' || phase === 'shown' || phase === 'sent') {
      actor.setSolid(true, { jump: true });
      actor.glow(true, true);
    } else if (isOrdered(thing)) actor.half(0.52);
    else if (phase === 'lack') actor.lack(true, true);
  }

  private async paint(thing: Thing, canvas: HTMLCanvasElement): Promise<void> {
    const actor = await this.summon(thing);
    if (!this.tiled || !canvas.isConnected) return;
    const pixels = sharpness(canvas);
    if (isBoxed(thing)) {
      this.box.hold(thing.size);
      this.box.close();
      this.box.update(0.001);
      copyTo(canvas, this.stage.snap(this.box, pixels));
      return;
    }
    this.still(thing, actor);
    actor.night = this.stage.still;
    actor.photo(() => {
      actor.update(0.001, this.stage.time);
      copyTo(canvas, this.stage.snap(actor, pixels, { shade: thing.phase === 'here' || thing.phase === 'shown' ? 1 : 0.5 }));
    });
  }

  async portrait(thing: Thing, canvas: HTMLCanvasElement): Promise<void> {
    // 形を待つ間に、前の物の絵を残さない。別の物に替わっていたら、描かない
    this.sitters.set(canvas, thing);
    canvas.width = 0;
    const actor = await this.summon(thing);
    if (this.sitters.get(canvas) !== thing || !canvas.isConnected) return;
    // 台の上の姿は、撮った後に戻す
    const { yaw, open } = actor;
    const kept = [yaw.x, open.x, open.to] as const;
    yaw.x = actor.view.yaw;
    open.x = 0;
    open.to = 0;
    actor.night = this.stage.still;
    actor.photo(() => {
      actor.update(0.001, this.stage.time);
      copyTo(canvas, this.stage.snap(actor, sharpness(canvas)));
    });
    [yaw.x, open.x, open.to] = kept;
    this.stage.dirty = true;
  }

  async shoot(thing: Thing, canvas: HTMLCanvasElement, pixels: number): Promise<void> {
    const actor = await this.summon(thing);
    if (actor === this.blob) throw new Error('形を読めない');
    actor.photo(() => {
      actor.update(0.001, this.stage.time);
      copyTo(canvas, this.stage.snap(actor, pixels, { night: this.stage.night.x, up: this.tilt.x }));
    });
    this.stage.dirty = true;
  }

  /** 一覧の絵を、描き直す（絵の数が変わった、段が進んだ） */
  repaint(): void {
    cancelAnimationFrame(this.painting);
    this.painting = requestAnimationFrame(() => void this.paintAll());
  }

  private async paintAll(): Promise<void> {
    const tiles = [...this.room.tiles];
    if (!this.tiled || (tiles.length === 0 && !this.homing)) return;
    const { homing } = this;
    for (const [thing, canvas] of tiles) await this.paint(thing, canvas);
    if (!this.tiled || this.homing !== homing) return;
    this.homing = null;
    const canvas = homing ? this.room.tiles.get(homing) : undefined;
    if (!homing || !canvas || this.calm.matches || isBoxed(homing)) {
      this.stage.put();
      return;
    }
    this.flyHome(homing, canvas);
  }

  /** 部屋や台にあった物が、自分の絵の所へ戻る */
  private flyHome(thing: Thing, canvas: HTMLCanvasElement): void {
    const actor = this.actorOf(thing);
    if (!actor) return;
    const rect = canvas.getBoundingClientRect();
    this.still(thing, actor);
    this.stage.put(actor);
    this.flying = true;
    const { el, span, at } = actor.framing();
    if (this.spreading) this.spreading = false;
    else this.stage.frame({ cx: window.innerWidth / 2, cy: window.innerHeight * 0.4, s: Math.min(window.innerWidth, window.innerHeight) * 0.8, el, span, at }, true);
    this.stage.frame({ cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2, s: rect.width, el, span, at });
    canvas.style.visibility = 'hidden';
    this.after(0.6, () => {
      canvas.style.visibility = '';
      this.stage.put();
      this.flying = false;
    });
  }

  // ---- 見つける：本当の大きさの比で、1つの台に並ぶ

  /** 台に立つ役者。形のない商品は、白い箱 */
  private rowActor(thing: Thing): Actor | null {
    if (thing.shape) return this.cast.get(thing.shape.key) ?? null;
    let box = this.boxes.get(thing.path);
    if (!box) {
      box = new Box();
      box.hold(thing.size);
      this.boxes.set(thing.path, box);
    }
    return box;
  }

  row(things: readonly Thing[], at: number, from: Rect | null, space: Space | null): void {
    this.view = 'find';
    this.measure();
    this.line = things;
    this.space = space;
    this.nook.hold(space, this.calm.matches);
    this.rowSquare.set(this.nook.fade.to, this.calm.matches);
    // となりの物は、箱の外に立つ
    const halves = things.map((thing) => Math.max(halfOf(thing), this.nook.across / 2));
    this.places = [];
    halves.forEach((half, index) => this.places.push(index > 0 ? this.places[index - 1] + halves[index - 1] + half + GAP : 0));
    this.rowAt = -1;
    this.rowX.set(Math.max(0, at), true);
    this.rowGap.set(1, true);
    this.rowTurn.set(0, true);
    // 部屋にいた物は、その場で小さくなって台に戻る。並んだ絵にいた物は、そこから大きくなる。ほかの物は、左右から来る
    const { arriving } = this;
    const lead = things[at] && !this.calm.matches ? this.rowActor(things[at]) : null;
    this.arriving = null;
    if (lead && arriving) {
      this.rowGap.set(5, true).set(1);
      this.rowTurn.set(near(arriving.yaw.x - lead.view.yaw), true).set(0);
    } else if (lead && from) {
      this.rowGap.set(2.4, true).set(1);
      this.stage.frame({ cx: from.left + from.width / 2, cy: from.top + from.height / 2, s: from.width, ...lead.framing() }, true);
    } else if (this.nook.moving) this.rowGap.set(0.7, true).set(1);
    this.stage.put(...things.map((thing) => this.rowActor(thing)).filter((actor) => actor !== null), this.nook);
    this.look(!(lead && (arriving ?? from)) && !this.nook.moving);
    void this.fill(things, at);
  }

  /** 真ん中に近い物から、読んで置く */
  private async fill(things: readonly Thing[], at: number): Promise<void> {
    const near = things.map((thing, index) => ({ thing, far: Math.abs(index - at) })).sort((a, b) => a.far - b.far);
    for (const { thing } of near) {
      if (thing.shape) await this.load(thing.shape);
      if (this.view !== 'find' || this.line !== things) return;
      const actor = this.rowActor(thing);
      if (!actor) continue;
      if (actor instanceof Box) actor.close();
      else {
        this.reset(thing, actor);
        actor.setSolid(true, { jump: true });
        actor.glow(true, true);
      }
      this.stage.add(actor);
      this.tickRow(0);
    }
  }

  private along(x: number): number {
    const { places } = this;
    if (places.length < 2) return 0;
    const index = clamp(Math.floor(x), 0, places.length - 2);
    return places[index] + (places[index + 1] - places[index]) * (x - index);
  }

  private get pitch(): number {
    const { places } = this;
    if (places.length < 2) return 80;
    const index = clamp(Math.floor(this.rowX.x), 0, places.length - 2);
    return places[index + 1] - places[index];
  }

  private tickRow(dt: number): boolean {
    const springs = [this.rowX, this.rowGap, this.rowTurn, this.rowSquare];
    const live = springs.some(({ busy }) => busy);
    for (const spring of springs) spring.step(dt);
    this.nook.pixel = this.stage.perPixel;
    const middle = this.along(this.rowX.x);
    this.line.forEach((thing, index) => {
      const actor = this.rowActor(thing);
      if (!actor || !this.stage.actors.has(actor)) return;
      const x = (this.places[index] - middle) * this.rowGap.x;
      actor.group.position.x = x;
      actor.group.visible = Math.abs(x) < FAR;
      if (this.view !== 'find') return;
      // 真ん中を向く。置く場所の箱がある時は、箱の向きにそろう
      const yaw = actor.view.yaw + clamp(x / 260, -0.6, 0.6) + (index === this.rowAt ? this.rowTurn.x : 0);
      actor.yaw.set(this.space ? yaw + (squared(actor.view.yaw, thing, this.space) - yaw) * this.rowSquare.x : yaw, true);
    });
    const at = clamp(Math.round(this.rowX.x), 0, this.line.length - 1);
    if (this.view === 'find' && at !== this.rowAt && this.line.length > 0) {
      this.rowAt = at;
      this.room.center(at);
    }
    return live;
  }

  pick(index: number): void {
    this.rowX.set(clamp(index, 0, Math.max(0, this.line.length - 1)));
    this.stage.dirty = true;
  }

  /** 選んだ物だけを残して、ほかは左右へ離れる */
  private leaveRow(actor: Actor): void {
    const index = this.line.findIndex((thing) => this.rowActor(thing) === actor);
    if (index < 0) return;
    this.leaving = true;
    this.nook.hold(null);
    actor.yaw.set(actor.view.yaw);
    this.rowX.set(index);
    this.rowGap.set(5);
    this.after(0.9, () => {
      this.leaving = false;
      this.rowGap.set(1, true);
      for (const other of this.stage.actors) other.group.visible = true;
      actor.group.position.x = 0;
      this.stage.put(actor);
    });
  }

  // ---- 手

  /** マウスのある方へ、物が少し振り向く。見る人が、首を動かしてのぞき込んだのと同じ。ふちと、光の映り込みが動く */
  private readonly peek = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse' || this.calm.matches || this.grab || this.hands?.busy || this.scale || this.beside.to) return;
    this.stage.side.set((1 - (event.clientX / window.innerWidth) * 2) * LEAN.side);
    this.stage.up.set(((event.clientY / window.innerHeight) * 2 - 1) * LEAN.up);
  };
  private readonly unpeek = (): void => {
    this.stage.side.set(0);
    this.stage.up.set(0);
  };

  private grabbed(): Actor | null {
    if (this.view === 'home') return this.ideaActor();
    return this.view === 'room' && this.thing ? this.actorOf(this.thing) : null;
  }

  private readonly down = (event: PointerEvent): void => {
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    this.canvas.setPointerCapture(event.pointerId);
    if (this.hands?.begin(event)) return;
    for (const [id, at] of this.hands?.giveUp() ?? []) this.fingers.set(id, at);
    this.seize(event);
  };

  /** 物をつかんだ（回す、めくる、ふたを上げる）。2本目の指なら、寄る */
  private seize(event: PointerEvent): void {
    this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.fingers.size === 2) {
      if (this.scale) this.room.measure(false);
      this.pinch = { gap: this.gapOfFingers(), near: this.near.x };
      if (this.grab) this.grab.moved = true;
      return;
    }
    this.grab = {
      x: event.clientX,
      y: event.clientY,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      speed: 0,
      yaw: this.grabbed()?.yaw.x ?? 0,
      tilt: this.tilt.x,
      row: this.rowX.x,
      lift: this.box.lift.x,
      moved: false,
    };
  }

  private gapOfFingers(): number {
    const [a, b] = [...this.fingers.values()];
    return a && b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 1;
  }

  private readonly move = (event: PointerEvent): void => {
    const held = this.hands?.move(event);
    if (held === 'held') return;
    if (held === 'free') {
      this.seize(event);
      return;
    }
    this.hover(event);
    const { grab, stage } = this;
    if (this.view === 'room' && this.thing) this.glance(event);
    if (this.fingers.has(event.pointerId)) this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pinch && this.fingers.size === 2) {
      this.near.set(clamp((this.pinch.near * this.gapOfFingers()) / this.pinch.gap, 0.6, 3), true);
      stage.dirty = true;
      return;
    }
    if (!grab) return;
    const dx = event.clientX - grab.x;
    const dy = event.clientY - grab.y;
    if (Math.hypot(dx, dy) > 6) grab.moved = true;
    const dt = event.timeStamp - grab.lastTime;
    if (dt > 0) {
      grab.speed = grab.speed * 0.6 + ((event.clientX - grab.lastX) / dt) * 0.4;
      grab.lastX = event.clientX;
      grab.lastTime = event.timeStamp;
    }
    if (!grab.moved) return;
    stage.dirty = true;
    if (this.view === 'find') {
      const last = this.line.length - 1;
      let x = grab.row - (dx * stage.perPixel) / this.pitch;
      // 端では、ゴムのように重くなる
      if (x < 0) x *= 0.3;
      if (x > last) x = last + (x - last) * 0.3;
      this.rowX.set(x, true);
    } else if (this.view === 'room' && this.thing?.phase === 'box') {
      this.box.lift.set(Math.max(0, grab.lift - dy * stage.perPixel), true);
    } else {
      this.grabbed()?.yaw.set(grab.yaw + dx * 0.0085, true);
      if (this.view === 'room') this.tilt.set(clamp(grab.tilt + dy * 0.28, -16, 66), true);
    }
  };

  /** 物が、指の方を見る */
  private glance(event: PointerEvent): void {
    const actor = this.thing && this.actorOf(this.thing);
    if (!actor) return;
    const { cx, cy, s } = this.stage.lens;
    actor.glance(clamp(((event.clientX - cx.x) / s.x) * 3, -1, 1), clamp(((event.clientY - cy.x) / s.x) * 3, -1, 1));
    window.clearTimeout(this.glanceOff);
    this.glanceOff = window.setTimeout(() => actor.glance(0, 0), 1800);
  }

  private readonly up = (event: PointerEvent): void => {
    if (this.hands?.end(event)) return;
    this.fingers.delete(event.pointerId);
    if (this.pinch) {
      if (this.fingers.size < 2) this.pinch = null;
      // 引き過ぎたら、元の大きさへ戻る
      if (this.near.x < 1) this.near.set(1);
      if (this.fingers.size === 0) this.grab = null;
      return;
    }
    const { grab } = this;
    this.grab = null;
    if (!grab) return;
    const tapped = !grab.moved && event.type === 'pointerup';
    if (this.view === 'find') {
      if (grab.moved) this.pick(Math.round(this.rowX.x - (grab.speed * 240 * this.stage.perPixel) / this.pitch));
      else if (tapped) this.tapRow(event);
      return;
    }
    const { thing } = this;
    if (this.view === 'room' && thing?.phase === 'box') {
      if (tapped || this.box.lift.x > LID_OPENS) this.room.openLid();
      else this.box.lift.set(0);
      return;
    }
    const actor = this.grabbed();
    if (grab.moved) {
      if (actor) actor.yaw.set(actor.yaw.x + grab.speed * 1.1);
      return;
    }
    if (!actor || !tapped) return;
    const hit = this.stage.hit(event.clientX, event.clientY, [actor.body]);
    if (!hit) return;
    if (this.view === 'home') {
      this.room.take();
      return;
    }
    if (!thing || !(thing.phase === 'ok' || thing.phase === 'here' || thing.phase === 'shown')) return;
    const touched = actor.touch(hit.object, hit.point);
    if (typeof touched === 'string') this.room.touched(touched);
    else if (touched) this.room.pressed();
    else this.turnInsideOut(actor);
  };

  private tapRow(event: PointerEvent): void {
    const index = this.line.findIndex((thing) => {
      const actor = this.rowActor(thing);
      return actor && this.stage.actors.has(actor) && this.stage.hit(event.clientX, event.clientY, [actor.body]);
    });
    if (index < 0) return;
    if (index === Math.round(this.rowX.to)) this.room.visit();
    else this.pick(index);
  }

  private readonly wheel = (event: WheelEvent): void => {
    event.preventDefault();
    if (this.view === 'find') {
      // 横に流す手つき（トラックパッド）も、縦に回すのも、となりへ
      const by = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      this.rowX.set(clamp(this.rowX.to + by / 420, 0, Math.max(0, this.line.length - 1)));
      window.clearTimeout(this.glanceOff);
      this.glanceOff = window.setTimeout(() => this.pick(Math.round(this.rowX.to)), 140);
    } else if (this.view === 'room' && !this.hands?.wheel(event)) this.near.set(clamp(this.near.to * Math.exp(-event.deltaY * 0.0022), 1, 3));
    this.stage.dirty = true;
  };

  // ---- 時計

  /** カードが右から来る分だけ、物は左へよける。物の横の位置を返す */
  private makeRoom(): number {
    const { card, stage } = this;
    if (!stage.actors.has(card)) return 0;
    const share = this.beside.x;
    if (this.beside.to === 0 && share < 0.02) {
      stage.remove(card);
      return 0;
    }
    const [width, depth] = this.thing?.size ?? [0, 0];
    const half = Math.hypot(width, depth) / 2;
    card.group.position.set((half + CARD_GAP / 2) * share + (1 - share) * 260, 0, 4);
    return -((CARD.width + CARD_GAP) / 2) * share;
  }

  private tick(dt: number): boolean {
    let live = false;
    this.room.tick(dt);
    for (const timer of this.timers) timer.left -= dt;
    const due = this.timers.filter(({ left }) => left <= 0);
    this.timers = this.timers.filter(({ left }) => left > 0);
    for (const { run } of due) run();
    this.hands?.tick(dt);
    this.watch(dt);
    for (const spring of [this.tilt, this.near, this.slide, this.beside, this.desk]) {
      if (spring.busy) live = true;
      spring.step(dt);
    }
    if (this.view === 'home' && !this.grab && !this.calm.matches) {
      const actor = this.ideaActor();
      if (actor) actor.yaw.to += dt * 0.3;
    }
    if ((this.view === 'find' && !this.tiled) || this.leaving) live = this.tickRow(dt) || live;
    if (this.view === 'room' && this.thing) {
      const actor = this.actorOf(this.thing);
      const { box, stage } = this;
      if (stage.actors.has(box)) {
        box.group.position.x = this.slide.x;
        if (actor && stage.actors.has(actor)) actor.group.position.set(this.slide.x, box.floor, 0);
      } else if (actor && !this.leaving) actor.group.position.set(this.makeRoom(), 0, 0);
      if (actor) this.raise(actor);
    }
    this.look();
    return live;
  }
}
