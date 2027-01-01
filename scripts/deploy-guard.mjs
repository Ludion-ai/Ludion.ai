// 本番に出す前の確かめ。npm run deploy と npm run deploy:www の中で動く。
// 出してよいのは、このリポジトリの main に入って push されたものだけ。枝から出すと、ほかの人が出したものを消してしまう。
// 飛ばす道（環境変数、引数）は作らない。止まったら、言われたとおりに揃えてから流し直す。
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** 本番に出してよいリポジトリ（package.json の repository。「github:<持ち主>/<名前>」）。 */
const REPO = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')).repository.replace(/^github:/, '');

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function stop(message) {
  console.error(`デプロイを止めた：${message}`);
  process.exit(1);
}

function gitOr(message, ...args) {
  try {
    return git(...args);
  } catch {
    return stop(message);
  }
}

// 書いたままの URL を見る（get-url は insteadOf で書き換えた先を返す）
const origin = gitOr(`origin が読めない。${REPO} を clone した作業ツリーから流す。`, 'config', '--get', 'remote.origin.url');
const name = /^(?:https:\/\/(?:[^@/]*@)?github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([^/]+\/.+?)(?:\.git)?\/?$/i.exec(origin)?.[1];
if (name?.toLowerCase() !== REPO.toLowerCase()) stop(`origin が ${REPO} ではない（${origin.replace(/\/\/[^@/]*@/, '//')}）。${REPO} を clone した作業ツリーから流す。`);

gitOr('git fetch origin が失敗した。ネットワークと GitHub の認証を確かめて、流し直す。', 'fetch', 'origin');
const head = gitOr('HEAD が読めない。main に入れて push したコミットから流す。', 'rev-parse', '--verify', 'HEAD');
const main = gitOr('origin/main が読めない。main に入れて push したコミットから流す。', 'rev-parse', '--verify', 'refs/remotes/origin/main');
if (head !== main) stop(`HEAD（${head.slice(0, 7)}）が origin/main（${main.slice(0, 7)}）と違う。main に入れて push し、それと同じコミットから流す。`);

// 未追跡のファイルも数える（ビルドに入ることがあるため）
const dirty = git('status', '--porcelain=v1', '--untracked-files=all').split('\n').filter(Boolean);
if (dirty.length > 0) stop(`コミットしていない変更が ${dirty.length} 件ある（${dirty.slice(0, 3).map((line) => line.slice(3)).join('、')}${dirty.length > 3 ? ' ほか' : ''}）。main に入れて push するか、片付けてから流す。`);

console.log(`デプロイの確かめ：HEAD は origin/main と同じ（${head.slice(0, 7)}）。コミットしていない変更なし。`);
