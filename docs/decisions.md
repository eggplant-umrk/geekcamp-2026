# 決めたこと

決めたことと、その理由を残す。新しいものを上に足す。

## 2026/12/13　CORS の許す Origin（ALLOWED_ORIGIN）

- `ALLOWED_ORIGIN` は wrangler.jsonc の vars ではなく secret で入れる。理由：Pages の URL がまだ決まっておらず、環境ごとに変わる値を git に置かずに済み、vars と secret に同じ名前を置くと deploy で上書きし合うため。他の名前と同じ手順（`wrangler secret put`）にそろえた。値は秘密ではない

## 2026/12/12　A8（クラウド）で決めたこと

- 進める順：plan.md の「必ず作る」のうち、外につながず新しいパッケージも要らないものを、保存の口 → 毎日の取り込み（connpass）→ ログインの口 の順で作る。plan.md の並びでは取り込みが先だが、取り込みはイベントを保存するので、保存の口を先に作った（依存の順）
- 「AI の短い質問（5 問くらい）」は今回は作らない。画面（あいらの持ち場）と問いの中身を一緒に決める必要があり、梅澤とあいらの答えが要るため（`docs/questions-for-user.md` の Q13）
- 毎日の取り込みは connpass だけにする。Zenn・Qiita の本物の取得は plan.md で「余裕があれば」にあり、記事は利用者ごとに診断のときに取るもので、毎日のバッチの形に合わないため
- 401 の返し方：`createBearerAuth` が `UnauthorizedError` を投げ、`app.ts` の `onError` が `unauthorized`（ErrorResponse の形）の 401 にする。理由：`AuthPort` の戻りの型と道ごとの OpenAPI の宣言を変えずに済み、web/ の `AppType` の型が壊れないため。本番の入り口にはまだつながない
- クラウドでは手元の `pnpm install` ができないので、型・Biome・テストの確かめは CI の結果で行う

## 2026/12/12　A6 で決めたこと

- 利用者の決め方：本番の入り口（`api/src/index.ts` の default export）は `X-Debug-User-Id` を見ず、見本の利用者に固定する（`createFixedUserAuth`）。ヘッダーが効くのは手元用の `api/src/local.ts`（`allowDebugUser: true`）とテストだけ。`local.ts` はデプロイしない。環境変数は読まない
- エラーの名前：AI の書き手が、ない根拠 ID などを返したときは、`POST /api/diagnoses` が 502 `ai_invalid` を返す（前は理由のない 500）。保存はしない
- レベルの規則：レベル 2 は「リポジトリ 1 以上かつ commit 5 以上、または記事・イベント参加が 1 以上」。版は `2026-12-12-v2`。モデルは `claude-sonnet-5-5`（1 人 1 日 10 回のまま）

## 2026/12/12　api/ に入れるパッケージの版（A5 の夜、リーダーが決めた）

- 決めたこと：`@anthropic-ai/sdk` は 1.19.0（1.20.0 は公開から 2 日以内だったため 1 つ前）。`postgres` は 3.4.11（4.3.0 は出たばかりの大きな版上げで、Drizzle が合うか分からないため）。`msw` は web/ と同じ 3.0.8
- 決めたこと：drizzle-kit が連れてくる esbuild の install スクリプトは動かさない（`allowBuilds: esbuild: false`）。理由：スクリプトを止めたままだと `pnpm install` が失敗して CI が落ちる。動かさない方が外に触れず、戻しやすい。drizzle-kit はこのままで動いた

## 2026/12/6　改行は LF にそろえる

- 決めたこと：改行は LF にそろえる。`.gitattributes` に `* text=auto eol=lf` を書いた
- 理由：Windows の手元で Biome が失敗したため（git が CRLF で取り出していた）

## 2026/12/6　stack-diagram の使い方

- 決めたこと：12/4 に一時フォルダへ取得した stack-diagram は、構成図の作り直しに使ってよい
- 新しく取ってくる・入れるのは、今までどおり先に梅澤に聞く

## 2026/12/5　作品名を「ノビシロ」に変えた

- 決めたこと：作品名を「ノビシロ」にする。英字は nobishiro（すべて小文字）
- 前の名前：ネクストコミット（仮の名前。今後は使わない）
- 理由：同名のサービス「NextCommit」があり、就活・エンジニア向けで分野が近いため
- 変えないもの：リポジトリ名 geekcamp-2026、`package.json` の name（import が壊れるため）
- 記録として前の名前を残す場所：`docs/ideas-pool.md`、`docs/from_consult/` の過去の文書、`docs/idea.md` の見出しの注記
- 正式な表記の置き場：`docs/project-facts.md`
