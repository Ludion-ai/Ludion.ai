import type { FullConfig } from '@playwright/test';

const TIMEOUT_MS = 60_000;

/** テストを始める前に、どのサーバーも、自分の形（準備中か、全員に出す形か）のページを返すまで待つ。違う形で走ると、テストの意味がなくなる。 */
async function waitFor(url: string, mark: string) {
  const deadline = Date.now() + TIMEOUT_MS;
  let last = 'まだ一度も応答がない';
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.status === 200 && (await response.text()).includes(mark)) return;
      last = `HTTP ${response.status}`;
    } catch (error) {
      last = String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`${url} が ${TIMEOUT_MS}ms 以内に ${mark} のページを返さなかった（最後：${last}）`);
}

export default async function globalSetup(_config: FullConfig) {
  await Promise.all([
    waitFor(`http://127.0.0.1:${process.env.LD_TEST_SOON_PORT}/`, 'data-site="soon"'),
    waitFor(`http://127.0.0.1:${process.env.LD_TEST_LIVE_PORT}/`, 'data-site="inside"'),
  ]);
}
