# Ludion

[ludion.ai](https://ludion.ai) のサイトのコードです。

Ludion はあなたのための電子の道具を AI が設計し、1個から作って届ける場になります。まだ準備中で、今のサイトは欲しい物を聞くところまでです。設計する側のプログラムは、ここには入っていません。

![4つのキーのキーボード。左は組んだ形、右は開いた形](docs/cover.webp)

絵は設計のデータから描いたもので、実物の写真ではありません。

## 動かす

Node.js 24 を使います。

```sh
npm ci
npm run dev   # http://localhost:5173
```

開くと準備中のページが出ます。その先の画面も見たいときは、`.dev.vars` に `SITE_MODE="live"` と書いてください。ログインまで試すなら、GitHub か Google の OAuth の値も同じファイルに書きます（名前は `worker/env.ts`）。このファイルはコミットしません。

テストは Playwright で流します。初回だけブラウザを入れてください。

```sh
npx playwright install --with-deps chromium webkit firefox
npm test
```

## 中身

1つの Cloudflare Worker です。React の画面を Worker が HTML にして返し、ブラウザがその上に載ります。

| 場所 | 中身 |
| --- | --- |
| `worker/` | Worker（Hono）。どの道をだれに開くかは `siteMode.ts` にあります |
| `src/` | 画面（React、Tailwind CSS）。文は `copy.ts` と `copy.en.ts` |
| `src/room/` | 物を立体で見せる部屋（three.js）。形のデータは `src/room/shapes/`、見本の中身は `src/sample/`。まだ公開していない物の例は、ここには入れていません（`src/examples/more.ts`） |
| `migrations/` | D1 の表 |
| `public/site/` | リンクを共有したときに出る絵 |
| `e2e/` | テスト |
| `www-redirect/` | www.ludion.ai を ludion.ai へ送る、小さな Worker |

2026年12月までは、UI の作品を集めて見せるサイトでした。`migrations/` の古い表は、そのころの名残で、退会した人のデータを消せるように残しています。

## ライセンス

[FSL-1.1-MIT](LICENSE.md)。読む、直す、自分で使うのは自由です。Ludion と競合するサービスに使うことだけを禁じ、各版は公開から2年で MIT になります。

脆弱性を見つけたときは、Issue に書かずに [SECURITY.md](SECURITY.md) の手順で知らせてください。

## English

The source code of [ludion.ai](https://ludion.ai). You describe an electronic gadget you want, an AI designs it, and it is made and delivered, starting from a single unit. That is the plan; the site isn't open yet and for now only asks people what they want. The software that does the designing is not in this repository.

Licensed under [FSL-1.1-MIT](LICENSE.md): read it, change it, use it for anything except a competing service. Each version becomes MIT two years after release. Please report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).
