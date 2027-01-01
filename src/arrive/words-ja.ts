// 日本語の文字。ブラウザで動いたその場で、入口の JS へ渡す（lib/arrival.ts）
import { copy } from '../copy';
import { wordsArrived } from '../lib/arrival';

wordsArrived('ja', copy);
