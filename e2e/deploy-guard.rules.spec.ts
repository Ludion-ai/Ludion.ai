// 本番に出す前の確かめ（scripts/deploy-guard.mjs）と、承認を待つかの決め方（deploy-gate.mjs）。
// 使い捨ての git リポジトリで試す。本物のデプロイは呼ばない。

import { expect, test } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');
const PUBLIC_URL = 'https://github.com/Ludion-ai/ludion.ai.git';
const env = { PATH: process.env.PATH, HOME: process.env.HOME };
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env }).trim();

let temp: string;
/** 作業するリポジトリ */
let work: string;
/** ほかの人の手元 */
let other: string;

test.beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'ludion-deploy-'));
  const origin = join(temp, 'origin.git');
  work = join(temp, 'work');
  other = join(temp, 'other');
  for (const dir of ['scripts', 'migrations']) mkdirSync(join(work, dir), { recursive: true });
  for (const file of ['scripts/deploy-guard.mjs', 'scripts/deploy-gate.mjs', 'package.json']) copyFileSync(join(ROOT, file), join(work, file));
  writeFileSync(join(work, 'migrations/0001.sql'), 'SELECT 1;\n');
  git(temp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(temp, 'init', '-q', '-b', 'main', work);
  git(work, 'add', '-A');
  git(work, 'commit', '-q', '-m', 'first');
  // origin の名前は公開のリポジトリ。取りに行く先は、insteadOf で手元の空のリポジトリにする
  git(work, 'remote', 'add', 'origin', PUBLIC_URL);
  git(work, 'config', `url.${pathToFileURL(origin).href}.insteadOf`, PUBLIC_URL);
  git(work, 'push', '-q', '-u', 'origin', 'main');
  git(temp, 'clone', '-q', origin, other);
});
test.afterEach(() => rmSync(temp, { recursive: true, force: true }));

test.describe('出す前の確かめ', () => {
  const guard = () => spawnSync(process.execPath, ['scripts/deploy-guard.mjs'], { cwd: work, encoding: 'utf8', env });

  /** 止まった：exit 1、何をすればよいかを1行で出す。 */
  function expectStopped(hint: RegExp) {
    const { status, stderr } = guard();
    expect(status).toBe(1);
    expect(stderr.trim().split('\n')).toHaveLength(1);
    expect(stderr).toMatch(/^デプロイを止めた：/);
    expect(stderr).toMatch(hint);
  }

  test('main と同じ中身なら通る。ssh の書き方と、名前の大文字小文字は問わない', () => {
    expect(guard()).toMatchObject({ status: 0, stderr: '' });
    git(work, 'config', `url.${git(work, 'config', '--get-regexp', 'insteadof').split(' ')[0].replace(/^url\./, '').replace(/\.insteadof$/, '')}.insteadOf`, 'git@github.com:ludion-ai/Ludion.ai');
    git(work, 'remote', 'set-url', 'origin', 'git@github.com:ludion-ai/Ludion.ai');
    expect(guard().status).toBe(0);
  });

  test('ほかのリポジトリからは出せない。URL の中の鍵を出さない', () => {
    git(work, 'remote', 'set-url', 'origin', 'https://user:secret@github.com/someone/ludion.ai.git');
    expectStopped(/origin が Ludion-ai\/ludion\.ai ではない/);
    expect(guard().stderr).not.toContain('secret');
  });

  test('push していないコミット、ほかの人が先に進めた main、コミットしていない変更、未追跡のファイルで止まる', () => {
    writeFileSync(join(work, 'new.ts'), '');
    expectStopped(/コミットしていない変更が 1 件ある（new\.ts）/);
    git(work, 'add', '-A');
    expectStopped(/コミットしていない変更/);
    git(work, 'commit', '-q', '-m', 'local');
    expectStopped(/origin\/main（[0-9a-f]{7}）と違う/);
    git(work, 'reset', '-q', '--hard', 'origin/main');
    git(other, 'commit', '-q', '--allow-empty', '-m', 'other');
    git(other, 'push', '-q', 'origin', 'main');
    expectStopped(/origin\/main（[0-9a-f]{7}）と違う/);
  });
});

test('承認を待つか：migration が増えたとき、前に出したコミットが読めないとき、いつも待つ設定のときは待つ', () => {
  const gate = (base: string | null, mode = 'auto') => spawnSync(process.execPath, ['scripts/deploy-gate.mjs', '--mode', mode, ...(base === null ? [] : ['--base', base])], { cwd: work, encoding: 'utf8', env }).stdout.split('\n')[0];
  const first = git(work, 'rev-parse', 'HEAD');
  git(work, 'commit', '-q', '--allow-empty', '-m', 'second');
  expect(gate(first)).toBe('## 承認なしで出す（production-auto）');
  expect(gate(first, 'approval')).toBe('## 承認を待つ（production）');
  for (const unknown of [null, '', 'f'.repeat(40)]) expect(gate(unknown)).toBe('## 承認を待つ（production）');
  writeFileSync(join(work, 'migrations/0002.sql'), 'SELECT 2;\n');
  git(work, 'add', '-A');
  git(work, 'commit', '-q', '-m', 'third');
  expect(gate(first)).toBe('## 承認を待つ（production）');
  // 後ろへ戻る（前に出したコミットが、出すコミットの祖先でない）ときも待つ
  const third = git(work, 'rev-parse', 'HEAD');
  git(work, 'checkout', '-q', first);
  expect(gate(third)).toBe('## 承認を待つ（production）');
});
