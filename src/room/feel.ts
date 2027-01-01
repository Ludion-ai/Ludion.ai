// 手ごたえと音。どちらも、この端末だけの設定。音は、その場で作る（音のファイルは持たない）。はじめは鳴らさない。

const KEYS = { touch: 'ld-haptics', sound: 'ld-sound' } as const;
/** はじめの選び */
const STARTS = { touch: true, sound: false } as const;

export type Sense = keyof typeof KEYS;

export function senses(sense: Sense): boolean {
  try {
    const kept = localStorage.getItem(KEYS[sense]);
    return kept === null ? STARTS[sense] : kept === '1';
  } catch {
    return false;
  }
}

export function setSense(sense: Sense, on: boolean): void {
  try {
    localStorage.setItem(KEYS[sense], on ? '1' : '0');
  } catch {
    // 残せないブラウザでは、読み直すと、はじめの選びに戻る
  }
}

/** この端末が、ふるえるか（iPhone のブラウザは、ふるえない） */
export const canBuzz = (): boolean => 'vibrate' in navigator && window.matchMedia('(pointer: coarse)').matches;

/** 高さ（Hz）、始まり（秒）、長さ（秒）、大きさ。高さが 0 なら、紙のこすれる音 */
type Note = readonly [pitch: number, from: number, length: number, loud: number];

/** 起きた事と、その手ごたえ（ミリ秒）、音 */
const FEELS = {
  tick: { ms: 3, notes: [[2100, 0, 0.02, 0.035]] },
  say: { ms: 6, notes: [[659, 0, 0.12, 0.04], [988, 0.07, 0.2, 0.04]] },
  lack: { ms: 10, notes: [[196, 0, 0.26, 0.09], [147, 0.05, 0.3, 0.07]] },
  real: { ms: 12, notes: [[523, 0, 1.1, 0.045], [784, 0.08, 1.2, 0.04], [1047, 0.16, 1.4, 0.035], [1568, 0.26, 1.7, 0.016]] },
  lid: { ms: 8, notes: [[0, 0, 0.34, 0.05]] },
  press: { ms: 6, notes: [[170, 0, 0.05, 0.1], [2600, 0, 0.012, 0.03]] },
  done: { ms: 12, notes: [[880, 0, 0.16, 0.045], [1319, 0.11, 0.6, 0.045]] },
} as const satisfies Record<string, { ms: number; notes: readonly Note[] }>;

export type Feel = keyof typeof FEELS;

let context: AudioContext | null = null;

function paper(audio: AudioContext, length: number): AudioNode & { start: (at: number) => void; stop: (at: number) => void } {
  const source = audio.createBufferSource();
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  source.buffer = buffer;
  return source;
}

function ring(audio: AudioContext, [pitch, from, length, loud]: Note): void {
  const at = audio.currentTime + from;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(loud, at + Math.min(0.012, length * 0.3));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(audio.destination);
  if (pitch === 0) {
    const source = paper(audio, length);
    const band = audio.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.8;
    band.frequency.setValueAtTime(500, at);
    band.frequency.exponentialRampToValueAtTime(2400, at + length);
    source.connect(band).connect(gain);
    source.start(at);
    source.stop(at + length);
    return;
  }
  const tone = audio.createOscillator();
  tone.type = 'sine';
  tone.frequency.value = pitch;
  tone.connect(gain);
  tone.start(at);
  tone.stop(at + length);
}

/** 起きた事を、手と耳に伝える */
export function feel(name: Feel): void {
  const { ms, notes } = FEELS[name];
  if (senses('touch')) navigator.vibrate?.(ms);
  if (!senses('sound')) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    for (const note of notes) ring(context, note);
  } catch {
    // 音を出せない機械もある
  }
}
