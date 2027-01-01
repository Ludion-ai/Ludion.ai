// テストのサーバーの D1 を直に読み書きする（wrangler の手元の D1。サーバーと同じ場所）。

import { test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const WEB = join(import.meta.dirname, '..');

export const quote = (text: string) => `'${text.replace(/'/g, "''")}'`;

/** このテストのサーバーの D1 と R2 の置き場。 */
export const stateDir = () => (test.info().project.name === 'soon' ? process.env.LD_TEST_SOON_DIR! : process.env.LD_TEST_LIVE_DIR!);

export function d1<T = Record<string, unknown>>(sql: string): T[] {
  const out = execFileSync(process.execPath, [join(WEB, 'node_modules/wrangler/bin/wrangler.js'), 'd1', 'execute', 'ludion-app', '--local', '--persist-to', stateDir(), '--json', '--command', sql], {
    cwd: WEB,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return (JSON.parse(out) as { results: T[] }[])[0].results;
}
