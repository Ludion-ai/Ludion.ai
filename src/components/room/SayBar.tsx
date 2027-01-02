import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useCopy } from '../../hooks/useCopy';
import { useMounted } from '../../hooks/useMounted';
import { WANT_LIMITS_TEXT } from '../../lib/want';
import { room, type ViewName } from '../../room/room';
import { Icon } from './icons';
import { Swap } from './Swap';
import { useScreen } from './useRoom';

/** 続けて送ったと見なす間（ミリ秒） */
const AGAIN = 700;
/** 見つけるの例を、1つずつ見せておく間（ミリ秒） */
const HINT_STAYS = 4000;

/** 手を置いたまま書き始められるか（ほかの欄や紙を使っている時は、じゃましない） */
const isIdle = (): boolean => !document.querySelector('dialog[open]') && (document.activeElement === document.body || document.activeElement === null);

/** 例を、かわるがわる見せる。今、何番目か */
function useTurn(on: boolean, count: number): number {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    setTurn(0);
    if (!on) return;
    const clock = window.setInterval(() => setTurn((now) => (now + 1) % count), HINT_STAYS);
    return () => window.clearInterval(clock);
  }, [on, count]);
  return turn;
}

/**
 * 言葉の欄。1つだけ。画面が変わっても、同じ欄が動く：作る（言う）、見つける（探す）、部屋（話しかける）。
 * 何も書かずに送ると、見せている例を、そのまま言う。
 */
export function SayBar({ view }: { view: ViewName }) {
  const text = useCopy().room;
  const screen = useScreen();
  const mounted = useMounted();
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const sent = useRef(-AGAIN);
  const [typed, setTyped] = useState('');
  const write = (words: string, drafting = false) => {
    setTyped(words);
    room.type(words, drafting);
  };

  const finding = view === 'find';
  const turn = useTurn(finding && typed === '', text.find.hints.length);
  const on = view === 'home' || finding || (view === 'room' && screen.say !== null);
  const label = view === 'home' ? text.home.label : finding ? text.find.label : (screen.say?.label ?? '');
  const hints = screen.say?.hints ?? [];
  const hint = view === 'home' ? screen.idea : finding ? text.find.hints[turn] : (hints[screen.hint % Math.max(1, hints.length)] ?? '');

  // 画面が変わったら、書きかけを持ち越さない
  useEffect(() => setTyped(''), [view, screen.thing]);

  // 遅い回線で、動き出す前に書き始めた言葉は、なくさない
  useEffect(() => {
    const field = input.current;
    if (!field) return;
    if (field.value) write(field.value);
    if (document.activeElement === field) room.attend(true);
  }, []);

  useEffect(() => {
    room.onTake = () => form.current?.requestSubmit();
    room.onFill = write;
    return () => {
      room.onTake = null;
      room.onFill = null;
    };
  }, []);

  // 隠れた欄に、字を打たせない
  useEffect(() => {
    if (!on) input.current?.blur();
  }, [on]);

  useEffect(() => {
    if (!on) return;
    const key = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || !isIdle()) return;
      if (event.key === '/') event.preventDefault();
      else if ([...event.key].length !== 1 || event.key === ' ') return;
      input.current?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [on]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const words = typed.trim();
    const rect = input.current?.getBoundingClientRect() ?? null;
    if (finding) {
      const { wall, none, named, found } = room.settle();
      // 並べて見ている時は、絞った一覧を見せる。1つずつの時は、真ん中の物の部屋へ
      if (wall && !none) input.current?.blur();
      else if (found) {
        input.current?.blur();
        room.visit();
      } else if (named) room.say(words, rect);
      return;
    }
    // 2度押しや、押したままの Enter で、例まで続けて言わない
    const again = event.timeStamp - sent.current < AGAIN;
    sent.current = event.timeStamp;
    if (!words && (again || !hint)) return;
    write('');
    // 物の部屋へ入る時は、キーボードをしまって、物を見せる
    if (view === 'home') input.current?.blur();
    room.say(words || hint, rect);
  };

  return (
    <form ref={form} className="room-say" role={finding ? 'search' : undefined} autoComplete="off" inert={!on} onSubmit={submit}>
      <Swap as="span" className="room-hint" text={hint} />
      <input
        ref={input}
        type="text"
        placeholder=" "
        value={typed}
        maxLength={WANT_LIMITS_TEXT.want}
        enterKeyHint={finding ? 'search' : 'send'}
        aria-label={label}
        aria-placeholder={hint}
        onChange={(event) => write(event.target.value, (event.nativeEvent as InputEvent).isComposing)}
        onCompositionEnd={(event) => write(event.currentTarget.value)}
        onFocus={() => room.attend(true)}
        onBlur={() => room.attend(false)}
      />
      {/* 2つは別のボタン。同じ物として使い回すと、「消す」を押した時に、送るボタンに変わって、そのまま送ってしまう */}
      {finding && typed ? (
        <button
          key="clear"
          type="button"
          aria-label={text.find.clear}
          onClick={() => {
            write('');
            input.current?.focus({ preventScroll: true });
          }}
        >
          <Icon name="close" />
        </button>
      ) : (
        // 動き出す前は、送らせない（ページが読み直されて、言葉が消えるため）
        <button key="go" type="submit" disabled={!mounted} aria-label={view === 'home' ? text.home.go : finding ? text.find.go : text.place.send}>
          <Icon name={finding ? 'find' : 'up'} />
        </button>
      )}
    </form>
  );
}
