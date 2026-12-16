# CLAUDE.md（全セッション共通の決まり）

このリポジトリで作業する AI のセッションは、始める前にここを読む。
人向けの決まりは `docs/GitHub運用ルール.md`、事実（表記・日程・場所）は `docs/project-facts.md` にある。

## 1. ことば

- 途中の行も含めて、すべて日本語で書く（進み具合の一言、報告、commit、PR、コードのコメント）
- サブエージェントに任せるときは、頼みの文にも「途中も日本語」と、この決まりを入れる

## 2. Git と GitHub

- 始める前に、最新の `main` を取り込む
- `main` に直接 push しない。ブランチ → PR の順で入れる
- `--force` と `reset --hard` は使わない
- PR のマージは、どの機械でも、次の 2 つがそろえば、リーダーが自動でしてよい。PR ごとの許可は要らない（2026/12/12、梅澤の了承済み）。やり方は Create a merge commit
  - その PR の CI が success
  - 作るのに関わっていない担当（sonnet）が差分を点検して、問題が無い
- 手元で確かめられる機械では、手元の確かめ（型・Biome・Vitest・web の build）も通す。クラウドのように手元で確かめられない機械では、CI の結果で確かめる
- 確かめが 1 つでも通らなければマージしない。担当に直させるのは 2 回まで。それでもだめなら報告の「止まった所」に書く。別の機械が作業中の枝にもマージしない
- PR を作ったこと・マージしたことは、そのつど必ず報告する（PR の URL・マージ commit の番号・CI の実行番号・通った確かめ）
- CI は Linux で動くので、Windows だけで起きる問題（改行など）は、Windows の機械で確かめる
- commit と PR に、`Co-Authored-By`・`Generated with` などの AI の末尾の行を付けない
- PR の本文に「AI で作った部分」は書かなくてよい
- GPG 署名は今の設定のままにする（付けたり外したりしない）
- 頼まれていないファイルを commit に入れない。入れる前に `git status` で確かめる
- Worker（api）は、main に入っても自動では本番に出ない。api に関わる PR をマージしたら、リーダーが手元で最新の `main` を取り込み、`api/` のフォルダで `pnpm exec wrangler deploy` を打ってよい。PR ごとの許可は要らない（2026/12/16、梅澤の了承済み）
  - 出したあと、本番の `/api/health` と `/api/questions` を確かめ、報告に Version ID と確かめた結果を書く
  - health が 200 でなければ、すぐ止めて梅澤に知らせる（画面を見本のモードに戻すかは梅澤が決める）
  - してよいのは `wrangler deploy` だけ。ほかの wrangler の操作は「4. 先に梅澤に聞くこと」のとおり

## 3. 秘密の値

- 秘密の値（API キー、Webhook の URL など）は、`.env` とデプロイ先の環境変数にだけ置く
- 表示しない。commit しない。ログや報告に貼らない
- どこに何があるかの一覧は `docs/project-facts.md`（中身は書かない）

## 4. 先に梅澤に聞くこと

次のことは、やる前に梅澤に聞く。

- お金がかかること
- アカウントの操作（Cloudflare・Supabase・Vercel・Claude など）、API キーの作成、デプロイ
  - ただし、api に関わる PR をマージしたあとの `pnpm exec wrangler deploy`（Worker を出す）は、リーダーが聞かずにしてよい（2026/12/16、梅澤の了承済み。「2. Git と GitHub」）
  - `wrangler secret put`・`wrangler login`・`wrangler rollback`・Cloudflare の設定の変更・Worker を消すことは、今までどおり先に聞く
- 消すこと（ファイル、ブランチ、データ）。ただし、main にマージ済みのブランチ（手元もリモートも）は聞かずに消してよい（2026/12/13、梅澤の了承済み）
- 外への公開
- ログイン

## 5. 報告の形

報告は、次の3つに分けて、証拠付きで書く。

1. 入れた commit（ハッシュ、PR の URL、`gh` の結果）
2. 確かめたこと（何を、どう確かめたか）
3. 確かめていないこと

事実のとおりに書く。頼まれた内容と出来上がりがずれたら、自分で直す。

## 6. データの形

- 正とするデータの形は、`shared/` の Zod（`shared/src/`）
- 新しい機能を作るときは、まず `shared/` を読む。形を変えるときは、`shared/` を先に直し、例の JSON（`shared/examples/`）とテストも合わせる
- API と画面は、`shared/` の形を使う。同じ形を別の場所に書き直さない

## 7. 作りの方針

- 数える・比べる・レベル判定・差分・イベントの絞り込み・日付の計算は、コードでやる
- AI は「選んで書く」だけ
- AI の出力に含まれる根拠 ID とイベント ID は、コードで実在を確かめる（`shared/` の `DiagnosisSchema` が確かめる）

## 8. 数字

- 数字（費用・時間）は、`docs/numbers.md` にだけ書く
- ほかの文書やスライドでは、`docs/numbers.md` から引用する。別の場所に書き直さない

## 9. 迷ったとき

- 迷って止まりそうなときは、止まらずに `docs/questions-for-user.md` に書いて、ほかを進める
- 書き方は「選ぶ形」にする。選択肢を並べ、おすすめを先頭に置く

## 10. 入れてよいパッケージ

- 全体で入れてよいのは、zod・typescript・vitest・Biome・hono
- `web/` では、加えて次のものを入れてよい（2026/12/6、梅澤の了承済み）
  - react・react-dom・@types/react・@types/react-dom（型だけ。devDependencies に入れる）
  - vite・@vitejs/plugin-react
  - tailwindcss・@tailwindcss/vite
  - @tanstack/react-query
  - msw
  - shadcn/ui が入れるもの（class-variance-authority・cn・radix-ui・使う部品の @radix-ui/*・lucide-react・tw-animate-css・shadcn・clsx・tailwind-merge）
  - 今入っているのは class-variance-authority・cn・radix-ui・tw-animate-css・shadcn（`cn` と `shadcn` は shadcn 公式のパッケージ。2026/12/6 に了承）。部品は `pnpm dlx shadcn@latest add <部品>` で足す
- `api/` では、加えて次のものを入れてよい（2026/12/12、梅澤の了承済み）
  - @hono/zod-openapi・drizzle-orm・drizzle-kit・postgres・@anthropic-ai/sdk・msw
  - wrangler（devDependencies。手元で api/ を立てるだけ。デプロイとログインはしない。2026/12/12、Q12 で了承）
  - drizzle-kit が連れてくる esbuild の install スクリプトは動かさない（`pnpm-workspace.yaml` の `allowBuilds` で `esbuild: false`）
- ほかが必要になったら、入れずに `docs/questions-for-user.md` に書く
- `web/` のフロントは React + Vite + TypeScript（Cloudflare Pages）。Tailwind・shadcn/ui・TanStack Query・MSW を使う

## 11. 確かめるコマンド

```bash
pnpm install
pnpm typecheck   # 型の確認
pnpm lint        # 静的解析（Biome）
pnpm test        # テスト（Vitest）
pnpm --filter web build   # web の build（出力は web/dist）
pnpm dev         # 画面を手元で動かす（見本のデータが出る）
```
