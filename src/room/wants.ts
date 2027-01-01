// 本当に頼んだ物。サーバーにある「欲しい物」を、部屋の物として見せる。送る前の下書きは、このタブにだけ置く。
// 進み具合と返事は、運営が手で入れた物だけを出す。まだ起きていない事を、進んだように見せない。

import type { Copy } from '../copy';
import { localizedPath, type Locale } from '../i18n';
import { dayOf } from '../lib/day';
import { cancelOwnWant, fetchOwnWant, fetchOwnWants, postWant, type OwnWant, type OwnWantDetail, type WantStatus } from '../lib/want';
import { newId } from './id';
import type { Source } from './library';
import type { Room } from './room';
import { makeThing, type Act, type Facts, type Host, type Lines, type Phase, type Ruler, type Thing } from './thing';

const PHASES: Record<WantStatus, Phase> = { received: 'asked', read: 'think', designing: 'shape', making: 'work', shipped: 'sent' };
/** 値段のつまみの右の端（円） */
const PRICE_MAX = 100_000;
/** 送る前の下書きを置く所。URL には入れない（URL は GA4 に届くため） */
const DRAFTS = 'ld-want-carry';

type Draft = Pick<Thing, 'path' | 'words' | 'value'>;
/** ある物と同じ言葉なら、その形で見せる */
type Lookup = (words: string) => Pick<Thing, 'shape' | 'size'> | null;

interface Note {
  /** サーバーにある分。下書きでは null */
  want: OwnWant | OwnWantDetail | null;
  busy: boolean;
  error: string | null;
}

interface Options {
  room: Room;
  copy: Copy;
  locale: Locale;
  lookup: Lookup;
}

const idOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

export class Wants implements Source {
  /** ログインしているか（答えが来るまでは false） */
  signed = false;
  private readonly room: Room;
  private readonly copy: Copy;
  private readonly locale: Locale;
  private readonly lookup: Lookup;
  private readonly notes = new WeakMap<Thing, Note>();
  private readonly ruler: Ruler;
  private first: Promise<OwnWant[] | null> | null = null;

  constructor({ room, copy, locale, lookup }: Options) {
    this.room = room;
    this.copy = copy;
    this.locale = locale;
    this.lookup = lookup;
    try {
      // 前の形が、この端末に残した控え。もう使わないので、消す
      localStorage.removeItem('ld-sent-wants');
    } catch {
      // 置けないブラウザには、残ってもいない
    }
    const text = copy.room.wants.draft;
    this.ruler = { from: 0, to: PRICE_MAX, step: 1000, pitch: 9.8, label: text.label, show: (value) => (value < 500 ? text.undecided : copy.room.yen(Math.round(value / 1000) * 1000)) };
  }

  /** 本人だけの画面では、ログインしているか（/api/me）の答えを待たずに、読み始める */
  hurry(): void {
    this.first ??= fetchOwnWants();
  }

  async load(): Promise<readonly Thing[]> {
    const drafts = this.readDrafts();
    if (!this.signed && !this.first) return drafts;
    const list = await (this.first ?? fetchOwnWants());
    this.first = null;
    if (!list) {
      if (this.signed) throw new Error('頼んだ物を読めなかった');
      return drafts;
    }
    return [...drafts, ...list.map((want) => this.thingOf(want))];
  }

  async open(path: string): Promise<Thing | null> {
    if (!/^\/requests\/[0-9a-f]{32}$/.test(path)) return null;
    const draft = this.readDrafts().find((thing) => thing.path === path);
    if (draft) return draft;
    const want = await fetchOwnWant(idOf(path));
    return want && want !== 'missing' ? this.thingOf(want) : null;
  }

  /** 下書きだけを、このタブに残す（ログインの画面へ行って、戻ってきても、続けられる） */
  save(things: readonly Thing[]): void {
    const drafts: Draft[] = things.filter((thing) => thing.phase === 'draft' && this.notes.has(thing)).map(({ path, words, value }) => ({ path, words, value }));
    try {
      if (drafts.length > 0) sessionStorage.setItem(DRAFTS, JSON.stringify(drafts));
      else sessionStorage.removeItem(DRAFTS);
    } catch {
      // 置けないブラウザでは、読み直すと消える
    }
  }

  private readDrafts(): Thing[] {
    try {
      const list: unknown = JSON.parse(sessionStorage.getItem(DRAFTS) ?? '[]');
      return Array.isArray(list) ? (list as Draft[]).map((draft) => this.draftOf(draft)) : [];
    } catch {
      return [];
    }
  }

  begin(words: string, like?: Thing): Thing {
    const thing = this.draftOf({ path: `/requests/${newId()}`, words, value: 0 });
    if (like) Object.assign(thing, { shape: like.shape, size: like.size, tone: like.tone });
    return thing;
  }

  private draftOf(draft: Draft): Thing {
    return this.make({ ...draft, phase: 'draft' }, null);
  }

  private thingOf(want: OwnWant | OwnWantDetail): Thing {
    return this.make({ path: `/requests/${want.id}`, words: want.want, phase: PHASES[want.status] }, want);
  }

  private make(part: Pick<Thing, 'path' | 'words' | 'phase'> & Partial<Thing>, want: Note['want']): Thing {
    const thing = makeThing({ ...this.lookup(part.words), ...part, host: this.host });
    this.notes.set(thing, { want, busy: false, error: null });
    return thing;
  }

  private noteOf(thing: Thing): Note {
    const note = this.notes.get(thing);
    if (!note) throw new Error('頼んだ物ではない');
    return note;
  }

  private day(day: string | null): string {
    return day ? dayOf(day, this.locale) : '';
  }

  // ---- 部屋に答える

  private readonly host: Host = {
    enter: (thing, refresh) => void this.read(thing, refresh),
    lines: (thing) => this.lines(thing),
    act: (thing) => this.act(thing),
    state: (thing) => {
      const { states, reply } = this.copy.room.wants;
      const { want } = this.noteOf(thing);
      if (!want) return states.draft;
      return want.reply_day ? reply.came : states[want.status];
    },
    facts: (thing) => this.facts(thing),
  };

  /** 1件の中身（返事など）を読む */
  private async read(thing: Thing, refresh: () => void): Promise<void> {
    const note = this.noteOf(thing);
    if (!note.want || 'reply' in note.want) return;
    const want = await fetchOwnWant(note.want.id).catch(() => null);
    if (!want || want === 'missing') return;
    note.want = want;
    refresh();
  }

  private lines(thing: Thing): Lines {
    const text = this.copy.room.wants;
    const { want, error } = this.noteOf(thing);
    if (!want) return { big: text.draft.title, sub: error ?? text.draft.sub };
    const since = want.status === 'received' ? '' : this.day(want.status_day);
    return { big: text.says[want.status], sub: want.status === 'received' || want.status === 'read' ? text.notStarted : since };
  }

  private act(thing: Thing): Act | null {
    const { draft, reply } = this.copy.room.wants;
    const { want, busy } = this.noteOf(thing);
    if (!want) {
      const label = busy ? draft.sending : this.signed ? draft.send : draft.login;
      return { ruler: this.ruler, key: { label, note: draft.note, busy, press: () => void this.send(thing) } };
    }
    if (!want.reply_day) return null;
    return { key: { label: reply.read, note: reply.day(this.day(want.reply_day)), press: () => this.room.sheet('facts') } };
  }

  private async send(thing: Thing): Promise<void> {
    const note = this.noteOf(thing);
    if (note.busy) return;
    this.room.ruler.finish();
    if (!this.signed) {
      // 下書きは、このタブに残っている。入ったら、この部屋へ戻る
      window.location.assign(`${localizedPath(this.locale, '/login')}?next=${encodeURIComponent(localizedPath(this.locale, thing.path))}`);
      return;
    }
    const { errors } = this.copy.soon.want;
    const price = Math.round(thing.value / 1000) * 1000;
    const fail = (error: string) => {
      note.busy = false;
      note.error = error;
      this.room.refresh();
    };
    note.busy = true;
    note.error = null;
    this.room.refresh();
    const answer = await postWant({ want: thing.words, why: '', now_doing: '', price_yen: price || null, x_handle: '', lang: this.locale }).catch(() => 'failed' as const);
    if (answer !== 'ok') {
      fail(answer === 'invalid' ? errors.want : answer === 'limited' ? errors.limited : errors.failed);
      return;
    }
    // 送った答えには番号がないので、一覧から、同じ言葉のいちばん新しい物を探す
    const list = await fetchOwnWants().catch(() => null);
    const today = new Date().toISOString().slice(0, 10);
    note.want = list?.find(({ want }) => want === thing.words.trim()) ?? { id: idOf(thing.path), want: thing.words, created_day: today, status: 'received', status_day: null, reply_day: null };
    note.busy = false;
    this.room.rename(thing, `/requests/${note.want.id}`);
    this.room.step(thing, 'asked');
  }

  private facts(thing: Thing): Facts {
    const text = this.copy.room.wants;
    const { want } = this.noteOf(thing);
    if (!want) {
      return {
        rows: [],
        notes: [],
        deeds: [{ key: 'discard', label: text.discard, run: () => this.leave(thing) }],
      };
    }
    const detail = 'reply' in want ? want : null;
    const doing = detail?.now_doing as keyof typeof this.copy.soon.want.nowDoingOptions | null | undefined;
    const rows: [string, string | null | undefined][] = [
      [text.rows.day, this.day(want.created_day)],
      [text.rows.status, text.states[want.status]],
      [text.rows.price, detail?.price_yen == null ? null : this.copy.room.yen(detail.price_yen)],
      [text.rows.now, doing && this.copy.soon.want.nowDoingOptions[doing]],
      [text.rows.x, detail?.x_handle && `@${detail.x_handle}`],
    ];
    const notes: [string, string | null | undefined][] = [
      [text.reply.title, detail?.reply],
      [text.rows.why, detail?.why],
    ];
    return {
      rows: rows.filter((row): row is [string, string] => Boolean(row[1])),
      notes: notes.flatMap(([title, body]) => (body ? [{ title, text: body }] : [])),
      deeds: [
        {
          key: 'cancel',
          label: text.cancel.label,
          ask: text.cancel.ask,
          run: async () => ((await cancelOwnWant(want.id).catch(() => false)) ? this.leave(thing) : text.cancel.failed),
        },
      ],
    };
  }

  /** この物をなくして、部屋を出る */
  private leave(thing: Thing): null {
    this.room.back();
    this.room.library.remove(thing);
    return null;
  }
}
