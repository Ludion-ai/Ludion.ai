# Ludion

[ludion.ai](https://ludion.ai) のサイトのソースコードです。

Ludion は、お客様専用の電子機器を AI が設計し、1台から製作してお届けするサービスです。現在は提供開始に向けて準備中で、サイトでは製作のご要望を受け付けています。設計を行うプログラムは、このリポジトリには含まれていません。

![4 キーのキーボード。左は組み立てた状態、右は分解した状態](docs/cover.webp)

設計データによる画像です。実物の写真ではありません。

## 実行方法

Node.js 24 を使用します。

```sh
npm ci
npm run dev   # http://localhost:5173
```

起動すると、準備中のページが表示されます。サイト内の画面を表示するには、`.dev.vars` に `SITE_MODE="live"` を設定してください。ログインを確認する場合は、GitHub または Google の OAuth の値も同じファイルに設定してください（名前は `worker/env.ts` に記載しています）。このファイルはコミットしないでください。

テストは Playwright で実行します。初回のみ、ブラウザのインストールが必要です。

```sh
npx playwright install --with-deps chromium webkit firefox
npm test
```

## 構成

1つの Cloudflare Worker で動作します。React の画面を Worker が HTML として返し、ブラウザ側で React が引き継ぎます。

| 場所 | 内容 |
| --- | --- |
| `worker/` | Worker（Hono）。各ページの公開範囲は `siteMode.ts` で定めています |
| `src/` | 画面（React、Tailwind CSS）。文言は `copy.ts` と `copy.en.ts` |
| `src/room/` | 製品を立体で表示する部分（three.js）。形状データは `src/room/shapes/`、見本の内容は `src/sample/`。未公開の製品の例は含まれていません（`src/examples/more.ts`） |
| `migrations/` | D1 のテーブル定義 |
| `public/site/` | リンクの共有時に表示する画像 |
| `e2e/` | テスト |
| `www-redirect/` | www.ludion.ai を ludion.ai へ転送する Worker |

2026年12月までは、UI 作品の公開サービスを提供していました。`migrations/` の以前のテーブルは、退会した利用者のデータを削除するために残しています。

## ライセンス

[FSL-1.1-MIT](LICENSE.md)。閲覧、改変、使用は自由です。禁止するのは、Ludion と競合するサービスでの使用のみです。各版は、公開から2年後に MIT ライセンスへ移行します。

脆弱性を発見した場合は、Issue に記載せず、[SECURITY.md](SECURITY.md) の手順でご報告ください。

## English

The source code of [ludion.ai](https://ludion.ai). Ludion is a service in which AI designs an electronic device exclusively for each customer, and the device is produced from a single unit and delivered. It is currently in preparation for launch, and the site accepts production requests. The software that performs the design is not included in this repository.

Licensed under [FSL-1.1-MIT](LICENSE.md). Viewing, modification, and use are permitted, except for use in a competing service. Each version is converted to the MIT License two years after its release. Please report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).
