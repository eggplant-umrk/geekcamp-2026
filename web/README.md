# web/

画面（フロントエンド）を置く場所。担当はあいら。
React + Vite + TypeScript（Cloudflare Pages）。Tailwind・shadcn/ui・TanStack Query・MSW を使う。

## 動かし方

リポジトリの一番上で、次の 2 つを打つ（Node.js 24 以上と pnpm が要る）。

```bash
pnpm install
pnpm dev
```

http://localhost:5173/ を開くと、画面が見られる。バックエンドは要らない（見本のデータが出る）。

## 画面

画面ごとの中身と、使うデータは `docs/screens.md` にある。

API の道ごとの説明（送るもの・返るもの・エラーの文）は `docs/api.md` にある。

| 画面         | URL                               |
| ------------ | --------------------------------- |
| はじめの画面 | http://localhost:5173/#/          |
| 質問         | http://localhost:5173/#/questions |
| 診断の結果   | http://localhost:5173/#/diagnosis |
| 話せるネタ帳 | http://localhost:5173/#/notebook  |

待ち時間の画面は、質問の画面で「診断する」を押すと、同じ画面の中で出る。`#/waiting` は見た目を確かめるための入口で、見本のときだけ動く（本物のモードでは質問へ移る）。

## フォルダ

| 場所                          | 中身                                                                                                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `src/pages/`                  | 画面（はじめ・質問・待ち時間・診断の結果・ネタ帳の 5 つ）。画面の切り替えは `src/App.tsx`（URL の `#` の後ろで切り替える）  |
| `src/components/ui/`          | shadcn/ui の部品。今は button と card だけ                                                                                  |
| `src/components/`             | 自分たちの部品                                                                                                              |
| `src/api/`                    | データを取りに行く処理。画面は `useLatestDiagnosis()` と `useNotebook()` を使う。本物の API につなぐときは、ここだけを直す  |
| `src/demo/`                   | 発表用の「デモの見本モード」の見本（`freshman.json`・`sophomore.json`・`questions.json`）と、それを返す処理（`backend.ts`） |
| `src/mocks/`                  | 見本のデータ（`diagnosis.json`・`notebook.json`）と、それを返す MSW の設定                                                  |
| `public/mockServiceWorker.js` | MSW が作ったファイル。手で書き換えない                                                                                      |

## 決まり

- データの形（型）は `shared/` の Zod から取る（`import type { Diagnosis } from "@next-commit/shared"`）。`web/` の中に型を書き直さない
- 画面に `fetch` を直接書かない。`src/api/` に足す
- 見本のデータを変えたら `pnpm test` を流す（`shared/` の形に合うかを確かめる）
- 見本のデータは、開発中（`pnpm dev`）だけ出る。build したものには入らない
- 入れてよいパッケージは `CLAUDE.md` の 10 にある

## shadcn/ui の部品を足すとき

部品は `pnpm dlx shadcn@latest add <部品>` で足す。そのままで動く（`web/` の中で打つ。`<部品>` は dialog などの名前）。

```bash
pnpm dlx shadcn@latest add <部品>
```

- 作られたファイル（`src/components/ui/`）は、書き直さなくてよい。commit の前に `pnpm format` を打つと、書き方がそろう
- 部品が使う `cn`・`radix-ui`・`tw-animate-css`・`shadcn` は入れてある。それ以外のパッケージが `web/package.json` に足されたら、commit せずに `docs/questions-for-user.md` に書く

## 本物の api/ につなぐとき

- 取得先は環境変数 `VITE_API_MODE` で選ぶ。`mock`（既定。MSW の見本）・`api`（本物の api/）・`demo`（発表用の見本。下の節）
- `web/.env.local` に `VITE_API_MODE=api` と `VITE_API_BASE_URL=（api/ の置き場所）` を書く。書き方の例は `web/.env.example`
- `.env.local` は commit しない。秘密の値は書かない
- `pnpm dev` を立て直すと切り替わる。`api` のときは MSW を動かさない
- `api` のときの取得（`src/api/client.api.test.ts`）は、本物の api/ の app にネット無しでつないで確かめている。`GET /api/diagnoses/latest`・`GET /api/notebook` が shared の Zod を通ること、`POST /api/diagnoses` が 201 で診断を返すこと、道が `endpoints.ts` と同じことを見る
- ログイン（`api` のときだけ。ログアウトの下線の文字も出る）：はじめの画面の「GitHub でログイン」が Supabase の GitHub ログイン（PKCE。`src/auth/`）へ進み、戻ったらトークンを受け取って質問の画面へ進む。`web/.env.local` に `VITE_SUPABASE_URL` と `VITE_SUPABASE_ANON_KEY`（公開してよい値だけ。`service_role` は入れない）が要る。ログアウトは、ログイン中だけ出る小さな下線の文字（暗い画面は右上、明るい画面は黒い帯の右）。手順は `docs/setup-keys.md` の 2-3、選んだ理由は `docs/questions-for-user.md` の Q26
- api/ を手元で立てる道具は入っている（wrangler。`docs/questions-for-user.md` の Q12）。立て方は `docs/deploy-steps.md` の 11-7（手元で偽の Claude をつないで確かめる手順）にある。デプロイとログインは、`CLAUDE.md` の 4 のとおり先に聞く
- 予備の口：`VITE_API_FALLBACK_URL`（`api` のときだけ）に Supabase の予備の口の置き場所を書くと、Cloudflare に 2 回送っても落ちたときだけ、同じ要求を 1 回予備の口に送る。くわしくは `docs/deploy-steps.md` の 11

## デモの見本モード（発表で本番が落ちたとき）

`VITE_API_MODE=demo` で build すると、外へ一切問い合わせず、見本の 2 人（1 年生 `example-freshman`・2 年生 `example-sophomore`）で、はじめ・質問・待ち時間・診断の結果・話せるネタ帳の画面を最初から最後まで見せられる。

- 切り替え方（リポジトリの一番上で。環境変数はコマンドの前に付ける）

  ```bash
  VITE_API_MODE=demo pnpm --filter web build   # 出力は web/dist。これを Pages などに置き直す
  VITE_API_MODE=demo pnpm dev                  # 手元で動かすだけなら
  ```

  Windows の PowerShell では `$env:VITE_API_MODE="demo"; pnpm --filter web build`。`web/.env.local` に `VITE_API_MODE=demo` と書いてもよい（`.env.local` は commit しない）
- 本物（`VITE_API_MODE=api`）で build した画面でも、URL に `?demo=` を付けると、この見本で動く（外へは問い合わせない。ログインも要らない）。本番の画面を本物に切り替えたあとも、発表は `?demo=freshman&step=0〜3`・`?demo=sophomore` で行える。`?demo=` を付けないときは本物（GitHub でログイン）
- 2 人の切り替えは URL で行う。`?demo=freshman`（1 年生。何も付けないときもこちら）、`?demo=sophomore`（2 年生）。例：`http://localhost:5173/?demo=sophomore#/diagnosis`。画面の切り替えは今までどおり `#/` の後ろ
- `step` は「何回目の診断まで済んでいるか」。見本の診断の回数は、1 年生が 3 回（Lv1 → Lv2 → Lv3）、2 年生が 2 回（Lv3 → Lv4）。レベルは、`api/src/level/level.ts` の規則（`LEVEL_RULE_VERSION`）で数えた値（`api/src/level/examples.test.ts` が確かめる）
  - `&step=0`：まだ 1 回も診断していない状態から始まる。質問に答えて診断すると 1 回目（1 年生は Lv1）、結果の下の「もう一度診断する」で診断するたびに次の回（1 年生は Lv2、Lv3。2 年生は Lv4）になり、上がるたびに赤い演出が出る
  - `&step=1`・`&step=2`：その回まで済んだ状態から始まる（ネタ帳は空）。2 年生の `step=2` は、最後まで済んだ状態と同じ
  - 付けない（`step=3` も同じ）：全部済んだ状態から始まる。1 年生は 3 回目（Lv3）、2 年生は 2 回目（Lv4）が最新で、各回のほめ言葉が 1 つずつ（1 年生 3 つ・2 年生 2 つ）保存されている
  - 1 回目は `diff` が `null`、2 回目以降は前回との差分（1 年生：Lv1 → 2、Lv2 → 3。2 年生：Lv3 → 4。増えた根拠つき）が出る
- 見本の流れ：1 回目の診断 → 次の診断（差分が出る）→ ネタ帳に保存 → 一覧。この流れを動かす関数（`createDemoBackend` の `runDiagnosis`・`savePraise`）は `src/demo/backend.ts` にある。画面のボタン（「診断する」・「ネタ帳に保存」）は、`src/api/client.ts` の `createDiagnosis`・`savePraise` を通る。見本のモードでも同じボタンで動く。URL の `step` で、途中の状態から始めることもできる
- 見本は `src/demo/*.json`。読み込むときに shared の Zod で確かめる（`pnpm test` でも確かめる）。2 人の `githubLogin` は `api/src/fixtures/` の見本と同じ
- 質問の一覧（`GET /api/questions` と同じ形）も返せる（`fetchQuestions`）。保存は `savePraise`

### なぜ MSW でなく、取得の関数の中で返すのか

MSW は service worker を登録して初めて動く。build したものでは動かさない決まり（`public/mockServiceWorker.js` は開発用）で、登録に失敗したり、古い worker が残っていたりすると、発表の場で見本が出ない恐れがある。取得の関数（`src/api/client.ts`）の中で直接見本を返せば、worker も fetch も要らず、通信が無い場所でも同じに動く。デメリットは、見本の JSON が build に入ること（小さいので気にしない）。

## 画面から呼ぶ関数（`src/api/client.ts`）

`fetchLatestDiagnosis`・`fetchNotebook`・`fetchQuestions`・`createDiagnosis(request)`・`savePraise(request)` の 5 つ。mock・api・demo のどれでも同じ名前・同じ戻り値で動く。エラーは `ApiError`（`message` が画面に出せる日本語）。api のログインのトークンは、`setAccessTokenProvider` で関数を渡す。くわしくは `docs/api.md`。

## 確かめるコマンド（リポジトリの一番上で）

```bash
pnpm typecheck            # 型の確認
pnpm lint                 # 静的解析（Biome）。pnpm format で自動で直せる
pnpm test                 # テスト（Vitest）
pnpm --filter web build   # build。出力は web/dist
```
