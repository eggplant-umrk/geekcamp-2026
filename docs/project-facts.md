# プロジェクトの事実

表記・場所・日程など、変わらない事実をここに集める。ほかの文書は、ここから引用する。
まだ決まっていないものは「未定」と書く。

## 場所

| もの | 場所 |
|---|---|
| 作業フォルダ（梅澤の PC） | `C:\Users\v25025vv\work\geekcamp-2026` |
| リポジトリ | https://github.com/eggplant-umrk/geekcamp-2026 （非公開。2026/12/4 に確認） |
| 本番の URL（画面） | https://nobishiro-m79.pages.dev （Cloudflare Pages。2026/12/13 に決まった） |
| 本番の URL（API） | https://nobishiro-api.v25025vv.workers.dev （Cloudflare Workers。2026/12/16 の 18 時に梅澤が出した。`docs/deploy-steps.md` の 3） |
| 技術構成の図 | `docs/architecture/stack.png`（もとは `docs/architecture/stack.html`） |

## Cloudflare Pages の設定に使う値

2026/12/13 に梅澤が Cloudflare Pages のプロジェクトを作った（学校のメールのアカウント）。入っている値は次のとおり（梅澤から聞いた。Cloudflare の画面は見ていない）。

| 設定 | 値 |
|---|---|
| 本番の URL | 上の「場所」の表の「本番の URL（画面）」 |
| 本番の枝（Production branch） | `main` |
| ルートのフォルダ（Root directory） | リポジトリの一番上（空のまま。`web` にしない。`shared/` を一緒に読むため） |
| build のコマンド（Build command） | `pnpm --filter web build` |
| 出力フォルダ（Build output directory） | `web/dist` |
| Node.js の版 | 24（`package.json` の engines に合わせる。Pages の環境変数 `NODE_VERSION` で指定する） |
| 環境変数 | `NODE_VERSION=24`、`VITE_API_MODE=api`、`VITE_API_BASE_URL`（上の「本番の URL（API）」）、`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`（公開用のキー。値はここに書かない）。2026/12/16 に `demo` から切り替えた |

- 出力フォルダは、2026/12/6 に手元で `pnpm --filter web build` を流して `web/dist` に出ることを確かめた
- 2026/12/16 から、本番は本物のモード（`VITE_API_MODE=api`）。GitHub でログインし、本物の API（上の Worker）で診断する。12/16 に梅澤と相談役が、本番で本物の診断が 1 回通ることを確かめた
- 発表の見本は、本物のモードのままでも `?demo=freshman`（`&step=0`〜`3`）と `?demo=sophomore` で、今までどおり見本のデータで動く（外へ問い合わせない。PR #81）。12/16 に本番で、freshman が Lv2→3、sophomore が Lv3→4 になることを確かめた
- `main` に入れたものは、Pages がすぐ作り直して本番に出る。MSW の見本は build に入らない
- 見本のモードに戻すときは `docs/deploy-steps.md` の 9

## 正式な表記

| もの | 表記 |
|---|---|
| 作品名 | ノビシロ |
| 作品名（英字） | nobishiro（すべて小文字） |
| 旧仮名 | 「ネクストコミット」は使わない（変えた理由は `docs/decisions.md`） |
| リポジトリ名 | geekcamp-2026（変えない） |
| パッケージ名 | `package.json` の name は変えない（import が壊れるため） |
| 大会名 | 技育CAMPハッカソン 2026年度 Vol.7（資料の PDF の表紙に合わせる） |
| チーム名 | cpy（すべて小文字。CPY や Cpy は使わない） |
| メンバー | 梅澤（バックエンド・AI・デプロイ）、あいら（フロントエンド・デバッグ） |

## 日程

`README.md` と `docs/idea.md` から写した。

| 日時 | 何があるか |
|---|---|
| 2026/11/30（月）19:00 | キックオフ（開発開始） |
| 2026/12/4 | 案を確定 |
| 2026/12/5 | 作品名を「ノビシロ」に変更 |
| 2026/12/7〜 | 実装を始める |
| 2週目〜前日 | 発表の投影練習（必ず1回） |
| 2026/12/19（土）21:00 | コードフリーズ（発表用の安定版デモの完成目標） |
| 2026/12/20（日）10:00 | スライドの共有 URL を名簿に記入（以後の編集は禁止） |
| 2026/12/20（日） | 成果発表。第 1 部と第 2 部に分かれ、ノビシロは第 1 部。時刻と持ち時間は `docs/numbers.md` の「発表」 |

## connpass API の使い方の決まり

- 1日1回のバッチ（Cron Triggers）で取ったイベントだけを、利用者に見せる
- 利用者の操作のたびに、connpass API をそのつど呼ばない
- 参加履歴は API から取らず、質問で聞く

## イベントの取得元

- 今の取得元は、チャレンジ掲示板の公開 JSON（`https://challenge-board-friends.vercel.app/items.json`。ログイン不要・秘密ではない）。毎朝の Cron（UTC 20:00 = 日本時間 5:00）で 1 回だけ読む。環境変数 `EVENTS_SOURCE`（`challenge_board` か `connpass`。無ければ `challenge_board`）で選び、URL は `CHALLENGE_BOARD_EVENTS_URL` で変えられる（Q32 の続き。`docs/decisions.md`）
- connpass は、キーを入れて `EVENTS_SOURCE=connpass` にすれば動く（今はキー無し）

## 秘密の置き場所の一覧

中身はここに書かない。

| もの | 置き場所 | 状態 |
|---|---|---|
| Discord の通知の送り先（`DISCORD_WEBHOOK_URL`） | GitHub の Secret | 登録済み（梅澤から聞いた。値は見ていない） |
| Langfuse のキー | `.env` と、デプロイ先の環境変数 | 未作成 |
| Sentry の送り先 | `.env` と、デプロイ先の環境変数 | 未作成 |
| connpass API のキー | `.env` と、デプロイ先の環境変数 | 未作成 |
| `ANTHROPIC_API_KEY`（Claude のキー） | 手元は `api/.dev.vars`、本番は Cloudflare の secret（`wrangler secret put`） | 手元と本番に入れた（本番は 2026/12/16、梅澤。値は見ていない） |
| `GITHUB_TOKEN`（GitHub のトークン） | 手元は `api/.dev.vars`、本番は Cloudflare の secret | 手元と本番に入れた（本番は 2026/12/16、梅澤。値は見ていない） |
| `SUPABASE_URL`（ログインの確かめ） | 手元は `api/.dev.vars`、本番は Cloudflare の secret | 手元と本番に入れた（本番は 2026/12/16、梅澤） |
| `DATABASE_URL`（Postgres の接続文字列） | 手元は `api/.dev.vars`、本番は Cloudflare の secret | 手元と本番に入れた（本番は 2026/12/16、梅澤。値は見ていない） |
| `CONNPASS_API_KEY`（connpass のキー） | 手元は `api/.dev.vars`、本番は Cloudflare の secret | 名前を決めた。まだ入れていない（取り込みをどうするか決まっていない。Q32） |
| `ALLOWED_ORIGIN`（画面の置き場所。CORS） | 手元は `api/.dev.vars`（localhost）、本番は Cloudflare の secret（Cloudflare Pages の URL） | 本番に入れた（2026/12/16、梅澤。値は「本番の URL（画面）」） |
| `VITE_API_FALLBACK_URL`（予備の口の URL） | Cloudflare Pages の環境変数 | 秘密ではない。入れた（2026/12/19、本番の画面の JS に入っていることをリーダーが確かめた。URL は `docs/deploy-steps.md` の 11） |
| 予備の口の Secrets（`ANTHROPIC_API_KEY`・`GITHUB_TOKEN`・`DATABASE_URL`・`ALLOWED_ORIGIN`） | Supabase の Edge Functions の Secrets | 値は書かない。梅澤が入れた（2026/12/17、相談役が Supabase の画面で 4 つの名前があることを確かめた。値は見ていない。手順は `docs/deploy-steps.md` の 11-2） |

- `.env` は `.gitignore` に入っていて、GitHub に上がらない
- 環境変数の名前は、作るときに決めてここに足す。api/（Workers）に入れる名前は 5 つ（`ANTHROPIC_API_KEY`・`GITHUB_TOKEN`・`SUPABASE_URL`・`DATABASE_URL`・`ALLOWED_ORIGIN`。`api/src/production.ts` の `API_ENV_NAMES`）。`CONNPASS_API_KEY` は今は使わない。`api/.dev.vars` も `.gitignore` に入っている（例は `api/.dev.vars.example`、名前だけ）
