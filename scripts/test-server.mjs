// テストのサーバー（playwright.config.ts の webServer）。ビルドの後に動く。
// 準備中（soon）と、全員に出す形（live）の2つを、それぞれ使い捨ての D1 と R2 で動かす。開発用の .wrangler/state には触らない。
// ログインは、手元の偽の GitHub と偽の Google へ行く。本物の値が .dev.vars にあっても使わない。
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { peopleSql } from './people.mjs';
import { PACKED, PROGRAM } from './test-inside.mjs';

const root = join(import.meta.dirname, '..');
const wrangler = join(root, 'node_modules/wrangler/bin/wrangler.js');
const { LD_TEST_SOON_PORT: soonPort, LD_TEST_LIVE_PORT: livePort, LD_TEST_GITHUB_PORT: githubPort, LD_TEST_GOOGLE_PORT: googlePort, LD_TEST_SOON_DIR: soonDir, LD_TEST_LIVE_DIR: liveDir } = process.env;
if (!soonPort || !livePort || !githubPort || !googlePort || !soonDir || !liveDir) throw new Error('playwright.config.ts から動かす');

// Chrome は 127.0.0.1 と localhost を別のサイトとして扱う。本物と同じく、GitHub と Google から別のサイトとして戻ってくる
const github = `http://localhost:${githubPort}`;
const google = `http://localhost:${googlePort}`;
const vars = {
  GITHUB_CLIENT_ID: 'fake-client-id',
  GITHUB_CLIENT_SECRET: 'fake-client-secret',
  GITHUB_WEB_URL: github,
  GITHUB_API_URL: github,
  GOOGLE_CLIENT_ID: 'fake-google-client-id',
  GOOGLE_CLIENT_SECRET: 'fake-google-client-secret',
  GOOGLE_AUTH_URL: `${google}/o/oauth2/v2/auth`,
  GOOGLE_TOKEN_URL: `${google}/token`,
  GOOGLE_JWKS_URL: `${google}/certs`,
  GOOGLE_ISSUER: google,
  // パスキーは IP アドレスでは動かないので、live のサーバーを localhost で開いたときだけ使える
  PASSKEY_RP_ID: 'localhost',
  PASSKEY_ORIGIN: `http://localhost:${livePort}`,
  RATE_KEY_SECRET: 'test-rate-key-secret',
};

const run = (args, persistDir) => execFileSync(process.execPath, args, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, CI: '1', LD_PERSIST_DIR: persistDir } });

/** ビルドの写しを、その形の .dev.vars で動かす（.dev.vars は1つのビルドに1つなので、形ごとに写す）。 */
function server(mode, port, persistDir) {
  const build = join(root, `dist/test_${mode}`);
  rmSync(build, { recursive: true, force: true });
  cpSync(join(root, 'dist/ludion_web'), build, { recursive: true });
  // wrangler dev は、routes があると Worker に見せる URL を本番の名前に書き換える。ログインの戻り先が本番になるので、写しから外す
  const config = join(build, 'wrangler.json');
  const { routes: _routes, ...rest } = JSON.parse(readFileSync(config, 'utf8'));
  writeFileSync(config, JSON.stringify(rest));
  writeFileSync(join(build, '.dev.vars'), Object.entries({ ...vars, SITE_MODE: mode }).map(([name, value]) => `${name}='${value}'\n`).join(''));

  rmSync(persistDir, { recursive: true, force: true });
  run([join(root, 'scripts/migrate.mjs')], persistDir);
  run([wrangler, 'd1', 'execute', 'ludion-app', '--local', '--persist-to', persistDir, '--command', peopleSql()], persistDir);
  // まだ公開していない例は、準備中の側にだけ置く（live の側は、置いていない時の形）
  if (mode === 'soon') {
    const put = (name, file) => run([wrangler, 'r2', 'object', 'put', `ludion-parts/inside/${name}`, '--local', '--persist-to', persistDir, '--file', file], persistDir);
    put('examples.js', join(root, 'scripts/test-examples.js'));
    // 手で動かせる物：形は公開しているランプ、中の回路とプログラムは、テストの物
    const made = join(root, 'dist/test_things');
    mkdirSync(made, { recursive: true });
    writeFileSync(join(made, 'key.inside'), PACKED);
    writeFileSync(join(made, 'chip.inside'), PROGRAM);
    put('things/test-key.shape', join(root, 'src/room/shapes/lamp.shape'));
    put('things/test-key.inside', join(made, 'key.inside'));
    put('things/test-chip.inside', join(made, 'chip.inside'));
  }
  return spawn(
    process.execPath,
    [wrangler, 'dev', '-c', config, '--ip', '127.0.0.1', '--port', port, '--persist-to', persistDir, '--inspector-port', '0', '--show-interactive-dev-session=false'],
    { cwd: root, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, CI: '1' } },
  );
}

const fake = (name) => spawn(process.execPath, [join(root, 'scripts', name)], { cwd: root, stdio: 'inherit' });
const processes = [fake('fake-github.mjs'), fake('fake-google.mjs'), server('soon', soonPort, soonDir), server('live', livePort, liveDir)];
const stop = () => processes.forEach((one) => one.kill());
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
processes.forEach((one) =>
  one.on('exit', (code) => {
    stop();
    process.exit(code ?? 0);
  }),
);
