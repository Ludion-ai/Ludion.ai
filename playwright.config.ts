import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import { Agent, setGlobalDispatcher } from 'undici';

/**
 * テストの Node の fetch は、接続を使い回さない（この設定は runner と各 worker の両方で読まれる）。
 * テストは wrangler d1 execute を execFileSync で呼び、その間 Node が止まる。サーバーが使い回しの接続を閉じても気づけず、
 * 次の fetch が閉じた接続に書いて落ちることがある。pipelining 0 は keep-alive を切る。
 */
setGlobalDispatcher(new Agent({ pipelining: 0 }));

/** テスト専用のポート。開発用（5173、4173）とぶつからない。同時に2つ走らせるときは、LD_TEST_PORT_BASE で全部をずらす。 */
const PORT = Number(process.env.LD_TEST_PORT_BASE ?? 4175);
const env = {
  LD_TEST_SOON_PORT: String(PORT),
  LD_TEST_LIVE_PORT: String(PORT + 1),
  /** 手元の偽の GitHub と Google（scripts/fake-github.mjs、fake-google.mjs） */
  LD_TEST_GITHUB_PORT: String(PORT + 2),
  LD_TEST_GOOGLE_PORT: String(PORT + 3),
  /** テストの D1 と R2。毎回作り直す */
  LD_TEST_SOON_DIR: join(import.meta.dirname, '.wrangler/test-soon'),
  LD_TEST_LIVE_DIR: join(import.meta.dirname, '.wrangler/test-live'),
};
Object.assign(process.env, env);

const SOON_URL = `http://127.0.0.1:${env.LD_TEST_SOON_PORT}/`;
const LIVE_URL = `http://127.0.0.1:${env.LD_TEST_LIVE_PORT}/`;

// 本番と同じビルドを試す（scripts/test-server.mjs）。1つのサーバーの D1 と回数の制限を全部のテストで使うので、順に走らせる
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  globalSetup: './e2e/global-setup.ts',
  use: {
    browserName: 'chromium',
    deviceScaleFactor: 1,
    locale: 'ja-JP',
    screenshot: process.env.CI ? 'only-on-failure' : 'off',
    trace: process.env.CI ? 'retain-on-failure' : 'off',
  },
  projects: [
    { name: 'soon', testMatch: /\.soon\.spec\.ts$/, use: { baseURL: SOON_URL } },
    { name: 'live', testMatch: /\.live\.spec\.ts$/, use: { baseURL: LIVE_URL } },
    // パスキーは IP アドレスでは動かないので、localhost で開く
    { name: 'passkey', testMatch: /\.passkey\.spec\.ts$/, use: { baseURL: `http://localhost:${env.LD_TEST_LIVE_PORT}/` } },
    { name: 'rules', testMatch: /\.rules\.spec\.ts$/, use: { baseURL: SOON_URL } },
  ],
  webServer: {
    command: 'npm run build && node scripts/test-server.mjs',
    url: LIVE_URL,
    reuseExistingServer: false,
    timeout: 180_000,
    env,
  },
});
