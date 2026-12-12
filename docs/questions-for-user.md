# 梅澤に聞きたいこと

迷ったことを「選ぶ形」で書く。おすすめを先頭に置く。答えが出たら「答え」に書いて、下の「済んだもの」に移す。

## まだ答えが出ていないもの

### Q13. GitHub の commit の数え方（2026/12/12、A7）

A7 で書いた問い合わせは、ほかの人の commit も含めた全部の数を返す。チームのリポジトリでは、本人の活動より多く見える。本物の取得を作るときまでに決まればよい。

- A（おすすめ）：本人の commit だけを数える（`history` に `author` の条件を付ける）
- B：全部の数のまま

### Q14. 記事を何ページ取るか（2026/12/12、A7）

Zenn の本物の返事には続きのページがあった。今の関数は渡された 1 ページ分だけを扱う。

- A（おすすめ）：新しい順の 1 ページ目だけを使う（問い合わせが少なくて済む）
- B：最後のページまで取る

## 済んだもの

### Q10. レベルの規則（2026/12/12、A5 の夜）

`shared/src/level.ts` には 1〜5 の形だけがあり、規則が無かった。A5 では、次の仮の規則（版 `2026-12-12-provisional`）で作った（`api/src/level/level.ts`）。上から順に、最初に当てはまったもの。

- 5：リポジトリ 8 以上・commit 300 以上・記事 3 以上・イベント参加 3 以上
- 4：リポジトリ 4 以上・commit 100 以上・（記事かイベント参加が 1 以上）
- 3：リポジトリ 2 以上かつ commit 20 以上、または「リポジトリ・記事・イベント参加」のうち 2 種類以上が 1 以上
- 2：リポジトリ・記事・イベント参加のどれかが 1 以上
- 1：それ以外

この規則だと、「ほぼ空の 1 年生」の見本（`api/src/fixtures/github-freshman.json`：授業の課題のリポジトリ 1 個、commit 3）はレベル 2 になる。リポジトリが 0 個ならレベル 1。デモで「1 → 2 に上がる」を見せるなら、見本を 0 個から始めるか、規則の 2 の条件を「リポジトリ 1 以上かつ commit 5 以上」のように上げる必要がある。

- A（おすすめ）：このまま仮で進め、後輩に使ってもらった結果を見て直す。直したら版を上げる
- B：今、梅澤が数を決める（どの数を変えるかを教えてほしい）
- 答え（2026/12/12、梅澤）：B。レベル 2 の条件を「リポジトリ 1 以上かつ commit 5 以上、または記事・イベント参加が 1 以上」にする。規則の版を上げ、見本の 1 年生がレベル 1 になることをテストで確かめる
- したこと：A6 で入れる（`docs/from_consult/2026-12-12_A6_クラウドでの続き.md`、結果は `docs/from_leader/2026-12-13_report.md` の「A6（クラウド）」）

### Q11. ログインが無いあいだ、API が利用者をどう決めるか（2026/12/12、A5 の夜）

まだログインが無いので、API は「ヘッダー `X-Debug-User-Id` があればそれ、無ければ見本の利用者」とした（`api/src/auth.ts` の口の向こう）。

- A（おすすめ）：12/16 の Supabase Auth まではこのまま。ログインができたら、口の中身だけを入れ替える
- B：ログインができるまで、本物の API を画面からつながない
- 答え（2026/12/12、梅澤）：A。ただし `X-Debug-User-Id` は本番（デプロイした API）では受け付けない。手元とテストだけで使える形にし、テストで確かめる
- したこと：A6 で入れる（同上）

### Q12. api/ を手元で立てる方法（2026/12/12、A5 の夜）

今の api/ は、テストの中（`app.request`）では動くが、手元でサーバーとして立てる道具が入っていない。画面を本物の api/ につないで手元で見るには、次のどれかが要る。

- A（おすすめ）：`wrangler`（Cloudflare Workers の手元の動かし方。デプロイ先と同じ動き。入れるのは了承が要る。アカウントは手元で動かすだけなら要らない）
- B：`@hono/node-server`（Node で立てる。軽いが、デプロイ先とは動きが少し違う）
- C：Node の `node:http` で、自分で 30 行ほどの口を書く（パッケージは増えない）
- 答え（2026/12/12、梅澤）：A。wrangler を `api/` の devDependencies に入れてよい（CLAUDE.md の一覧にも足す）。出たばかりの版なら 1 つ前の版にする。手元で立てるだけ。デプロイとログインはしない
- したこと：A6 で入れる（同上）

### Q1. レベルは何段にするか（2026/12/4）

- A（おすすめ）：5段のまま。1年生でも「1つ上がった」が起きやすく、差分をほめやすい
- B：3段にする。規則が単純になる
- 答え（2026/12/4、梅澤）：A。5段のままでよい
- したこと：`shared/src/level.ts` は 1〜5 のまま。レベルを決める規則は、まだ作っていない

### Q2. 大会名の表記をどちらにそろえるか（2026/12/4）

- A：「技育CAMP 2026 ハッカソン Vol.7」
- B：「技育CAMPハッカソン 2026年度 Vol.7」（`docs/idea.md` の表記）
- 答え（2026/12/4、梅澤）：B。資料の PDF の表紙に合わせて「技育CAMPハッカソン 2026年度 Vol.7」にそろえる
- したこと：`docs/project-facts.md`・`README.md`・`docs/ideas-pool.md` の冒頭を直した

### Q3. 前からある `app/` フォルダをどうするか（2026/12/4）

- A（おすすめ）：消す。置き場所が2つあると迷うため
- B：残す
- 答え（2026/12/4、梅澤）：A。消してよい
- したこと：`git rm` で `app/.gitkeep` を消し、`README.md` の表からも外した

### Q4. データの形で、仮に決めたところ（2026/12/4）

- 仮に決めたこと：
  - 利用者の ID は UUID（Supabase Auth の ID を使う想定）
  - 根拠の種類は4つ（GitHub のリポジトリ／記事／イベントへの参加／質問への回答）
  - イベントのむずかしさは4つ（はじめて向け／中級／上級／不明）。コードが決める
  - ほめる点は 0 個でもよい。次にやることは 1〜3 個
  - おすすめイベントの数に上限は付けていない
- 答え（2026/12/4、梅澤）：ほめる点は 1 個以上にする
- したこと：`shared/src/ai.ts` を 1 個以上に直し、0 個が弾かれるテストを足した。ほかの仮決めには答えが無かったので、そのままにしてある

### Q5. Windows の手元で `pnpm lint`（Biome）が改行のせいで失敗する（2026/12/6）

Windows では git がファイルを CRLF の改行で取り出すので、Biome が「改行が違う」と言って失敗する。中身の問題ではなく、CI（Linux）では通る。2026/12/6 に梅澤の PC で起きた。

- A（おすすめ）：`.gitattributes` に `* text=auto eol=lf` を足して、どの PC でも LF で取り出す。あいらの PC でも同じことが起きないようになる
- B：`biome.json` で改行の確かめをゆるめる
- C：そのままにして、Biome は CI の結果で見る
- 答え（2026/12/6、梅澤）：A。決まった。`.gitattributes` に `* text=auto eol=lf` を足す
- したこと：`.gitattributes` を足し、`git add --renormalize .` を流した。`docs/decisions.md` にも書いた

### Q6. React の型のパッケージ（`@types/react`・`@types/react-dom`）を入れてよいか（2026/12/6）

React は型を自分では持っていないので、TypeScript で画面（`.tsx`）を書くと、この 2 つが無いと型の確かめが通らない。A4 の頼みの一覧には入っていなかった。どちらも型だけのパッケージで、公開する画面の中身には入らない。

- A（おすすめ）：`web/` の devDependencies に `@types/react` と `@types/react-dom` を足す。CLAUDE.md の一覧にも足す
- B：入れない。`web/` の型の確かめをやめるか、型を手で書くことになる（CLAUDE.md の 6 に合わない）
- 答え（2026/12/6、梅澤）：A。入れてよい。`@types/node` も、`vite.config.ts` などの型の確かめに要るときだけ入れてよい
- したこと：`@types/react` と `@types/react-dom` を `web/` の devDependencies に入れ、CLAUDE.md の一覧に足した。`@types/node` は要らなかったので入れていない

### Q7. PR #4 がまだ main に入っていなかった（2026/12/6）

A4 は「PR #4 が main に入っていること」が前提だったが、始めたとき PR #4 は開いたままだった。マージは梅澤がするものなので、していない。

- したこと：PR #4 の枝 `docs/rename-nobishiro` の先から `feat/web-skeleton` を作った。A4 の PR は、PR #4 の枝に向けて作る
- A（おすすめ）：梅澤が PR #4 を先にマージする。そのあと A4 の PR の向き先を main に変える（PR #4 の枝を消すと、GitHub が自動で main に向け直す）
- B：A4 の PR を、PR #4 の中身ごと main に向ける
- 答え（2026/12/6、梅澤）：A。PR #4 をマージしてよい（やり方は Create a merge commit）
- したこと：PR #4 の CI が success であることを確かめてからマージし、枝 `docs/rename-nobishiro` を消した。PR #5 は自動では main に向き直らず、閉じた状態になった。そこで、消した枝を同じ commit でいったん戻し、PR #5 を開き直して main に向けてから、その枝をもう一度消した。main を `feat/web-skeleton` に取り込んだ（衝突なし）

### Q8. 話せるネタ帳のデータの形を、仮に決めた（2026/12/6）

`shared/` にネタ帳の形が無かったので、画面を作るために `shared/src/notebook.ts` に足した（例は `shared/examples/notebook.json`、テストは `shared/src/notebook.test.ts`）。

- 仮に決めたこと：
  - 保存したほめ言葉 1 つは、ID（`sp_…`）・もとの診断の ID・保存した日時・ほめ言葉・引用した根拠の写しを持つ
  - ほめ言葉が引用する根拠 ID は、一緒に持っている根拠に実在しないと弾く
  - API の道は、仮に `GET /api/diagnoses/latest`（診断の結果）と `GET /api/notebook`（ネタ帳）にした（`web/src/api/endpoints.ts`）
- A（おすすめ）：このまま進める。api/ を作るときに合わなければ、`shared/` を先に直す
- B：形や道を変える（どう変えるかを教えてほしい）
- 答え（2026/12/6、梅澤）：ネタ帳の形と API の道は仮。12/9〜10 のバックエンドの作業で梅澤が正式に決める

### Q9. shadcn/ui が今入れるパッケージが、了承の一覧と違った（2026/12/6）

shadcn/ui の今の CLI（4.24.1）で button と card を入れると、一覧に無い `radix-ui`（まとめ版）・`cn`・`tw-animate-css`・`shadcn` を入れようとした。一覧に無いので、これらは外した。

- はじめにしたこと（PR #5 を作ったとき）：CLI が作った button と card はそのまま使い、読み込み先だけを一覧にあるもの（`@radix-ui/react-slot`・`clsx`・`tailwind-merge`・`class-variance-authority`）に書き直した。`lucide-react` は button と card では使わないので、入れていない
- 困ること：あいらが CLI で部品を足す（`pnpm dlx shadcn@latest add …`）と、また一覧に無いパッケージが入り、読み込み先も `radix-ui`・`cn` になる
- A（おすすめ）：`radix-ui`・`cn`・`tw-animate-css`・`shadcn`・`lucide-react` を「入れてよい」に足す。あいらが CLI をそのまま使える
- B：今のまま。部品を足すたびに、読み込み先を手で書き直す
- 答え（2026/12/6、梅澤）：`radix-ui` と `tw-animate-css` は `web/` に入れてよい。`shadcn` は入れない（部品を足すときは `pnpm dlx shadcn@latest add <部品>`）。`cn` は入れない
- したこと：`radix-ui` と `tw-animate-css` を入れ、`@radix-ui/react-slot` を外した。button と card は、CLI が作った読み込み先（`radix-ui`・`cn`）に戻した。`"cn"` という読み込み先は、`web/src/lib/utils.ts`（clsx と tailwind-merge で書いた関数）を指す別名にした（`web/vite.config.ts` と `web/tsconfig.json`）。CLI が作る `index.css` の `@import "shadcn/tailwind.css";` の行は、`shadcn` を入れないので外したままにしてある
- `cn` を調べて分かったこと（入れても動かしてもいない。npm の情報と shadcn/ui の登録簿を読んだだけ）：
  - 出どころは `components.json` ではなく、shadcn/ui の登録簿（スタイル `new-york-v4`）。登録簿の `utils`・`button`・スタイル本体が、依存に `cn` を書いている
  - npm の `cn`（0.5.2）は、shadcn 本人が出しているパッケージ（リポジトリは `shadcn-ui/cn`）。説明は「clsx と tailwind-merge の置き換え」
  - 今の CLI が作る `src/lib/utils.ts` は `export { cn } from "cn"` の 1 行で、部品も `import { cn } from "cn"` と書く。前のように `utils.ts` に関数を書く形ではなくなっている
- 答えの続き（2026/12/6、梅澤）：`cn` は shadcn 公式のパッケージと分かったので、入れる。`shadcn` も devDependencies に入れる
- 続きでしたこと：`cn` と `shadcn` を入れ、`"cn"` の別名を外した。`index.css` の `@import "shadcn/tailwind.css";` を戻した。`pnpm dlx shadcn@latest migrate cn` を流し、使わなくなった `clsx` と `tailwind-merge` を外した。今は、CLI が作るものをそのまま使う形になっている
