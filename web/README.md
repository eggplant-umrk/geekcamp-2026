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

| 画面         | URL                               |
| ------------ | --------------------------------- |
| はじめの画面 | http://localhost:5173/#/          |
| 診断の結果   | http://localhost:5173/#/diagnosis |
| 話せるネタ帳 | http://localhost:5173/#/notebook  |

## フォルダ

| 場所                          | 中身                                                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/pages/`                  | 画面（3 つ）。画面の切り替えは `src/App.tsx`（URL の `#` の後ろで切り替える）                                              |
| `src/components/ui/`          | shadcn/ui の部品。今は button と card だけ                                                                                 |
| `src/components/`             | 自分たちの部品                                                                                                             |
| `src/api/`                    | データを取りに行く処理。画面は `useLatestDiagnosis()` と `useNotebook()` を使う。本物の API につなぐときは、ここだけを直す |
| `src/mocks/`                  | 見本のデータ（`diagnosis.json`・`notebook.json`）と、それを返す MSW の設定                                                 |
| `public/mockServiceWorker.js` | MSW が作ったファイル。手で書き換えない                                                                                     |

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

- 取得先は環境変数 `VITE_API_MODE` で選ぶ。`mock`（既定。MSW の見本）か `api`（本物の api/）
- `web/.env.local` に `VITE_API_MODE=api` と `VITE_API_BASE_URL=（api/ の置き場所）` を書く。書き方の例は `web/.env.example`
- `.env.local` は commit しない。秘密の値は書かない
- `pnpm dev` を立て直すと切り替わる。`api` のときは MSW を動かさない
- `api` のときの取得（`src/api/client.api.test.ts`）は、本物の api/ の app にネット無しでつないで確かめている。`GET /api/diagnoses/latest`・`GET /api/notebook` が shared の Zod を通ること、`POST /api/diagnoses` が 201 で診断を返すこと、道が `endpoints.ts` と同じことを見る
- api/ を手元で立てる道具はまだ無い（`docs/questions-for-user.md` の Q12）

## 確かめるコマンド（リポジトリの一番上で）

```bash
pnpm typecheck            # 型の確認
pnpm lint                 # 静的解析（Biome）。pnpm format で自動で直せる
pnpm test                 # テスト（Vitest）
pnpm --filter web build   # build。出力は web/dist
```
