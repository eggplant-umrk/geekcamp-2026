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

## 確かめるコマンド（リポジトリの一番上で）

```bash
pnpm typecheck            # 型の確認
pnpm lint                 # 静的解析（Biome）。pnpm format で自動で直せる
pnpm test                 # テスト（Vitest）
pnpm --filter web build   # build。出力は web/dist
```
