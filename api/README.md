# api/

Hono API（Cloudflare Workers で動かす予定）を置く場所。担当は梅澤。

- 今は入り口（`src/index.ts`）だけで、機能はまだ無い
- データの形は `shared/` の Zod を使う。ここに同じ形を書き直さない
- デプロイの設定はまだ無い（アカウントの操作は、先に梅澤に聞く）

## 保存の口（`src/store/`）

- `index.ts`：診断の保存の口 `DiagnosisStore`（`getLatest`・`save`・`getNotebook`）と、メモリの実装 `createMemoryStore`。本番の入り口は今もメモリ
- `events.ts`：イベントの保存の口 `EventStore`（`upsertEvents`・`listEvents`）とメモリの実装。同じ `source` と `sourceEventId` は上書きする。connpass の毎日の取り込みがこれを使う
- `rows.ts`：DB の行 ⇔ `shared/` の形をつなぐ純粋な関数。行から戻すときは、必ず `shared/` の Schema で確かめる
- `drizzle.ts`：上の 2 つの Drizzle の実装（`createDrizzleDiagnosisStore`・`createDrizzleEventStore`）。db は引数で受け取る。接続や環境変数は扱わない。まだどこからも使っていない

## connpass の毎日の取り込み（`src/ingest/connpass.ts`）

- `runConnpassIngest`：Cloudflare の Cron Triggers から呼ぶ（`index.ts` の `scheduled`）。1 日 1 回（日本時間の日付で、今日もう走っていたら何も取らずに skipped）
- connpass へのリクエストの間は 12 秒以上あける（`REQUEST_INTERVAL_MS`）。1 回の実行は 5 リクエストまで（`MAX_REQUESTS_PER_RUN`）
- 失敗したページがあっても、その日の実行は済みとして記録する（翌日まで取らない）
- 今は見本の JSON を返す偽の取得（`createFixtureConnpassFetcher`）とメモリの保存だけ。本物の connpass には問い合わせない

## ログインの口（`src/auth.ts`）

- `AuthPort`：リクエストから利用者の ID を返す口。`createDebugAuth`（手元用）・`createFixedUserAuth`（本番の入り口）に加えて、`createBearerAuth(verifier)` がある
- `AccessTokenVerifier`：アクセストークン（Supabase Auth の JWT）を確かめる口。通れば `{ userId }`、だめなら `null`。本物（JWKS・署名の確かめ）はまだ無く、偽物の `createFakeAccessTokenVerifier` だけ（テストと手元用）
- `createBearerAuth`：`Authorization: Bearer <token>` だけを見る。無い・形が違う・確かめに落ちたら 401（`code: unauthorized`）。`X-Debug-User-Id` は見ない
- 本物の確かめができるまで、本番の入り口（`src/index.ts`）にはつながない

## Claude の書き手（`src/ai/`）

- `client.ts`：`createAnthropicClient(env)`。キーは引数の `env.ANTHROPIC_API_KEY` から読む（`process.env` は読まない）。無ければ、キーの値を含まない文でエラー
- `praise.ts` の `createPraiseWriter` に、この client と `UsageLimiter` を渡す。モデルは `claude-sonnet-5-5`、構造化出力はツール `submit_praise`。system とツールにプロンプトキャッシュの印（`cache_control: ephemeral`）を付けている
- 上限は 1 人 1 日 10 回（作り直しも数える）・出力 1500 トークン（仮。値は `docs/numbers.md` と同じ）。超えたら Claude を呼ばない
- `src/index.ts` にはまだつないでいない（入口は別の担当が後でつなぐ）

## GitHub の本物の取得（`src/sources/github.ts`）

- `fetchGithubRepositories(login, { env, fetch })`：GitHub GraphQL を呼び、`githubResponseToEvidences` がそのまま受け付ける返事を返す。`fetch` は引数で差し替えられる（既定は `globalThis.fetch`）
- トークンは `env.GITHUB_TOKEN` から読む（値は書かない・ログやエラーに出さない）。無ければエラー
- commit は本人のものだけ数える（Q14）。先に `user(login)` の node id を引き（1 回目）、`history(author: { id })` に付けて取る（2 回目）
- `errors` を含む返事・HTTP が 200 でない返事はエラー。`ActivitySource` の github の部分に使う形で、入口（`index.ts`）にはまだつないでいない

## 本物の JWT の確かめ（`src/auth/supabase-jwt.ts`）

- `createSupabaseJwtVerifier({ env: { SUPABASE_URL }, now, fetchJwks?, jwks? })`：Supabase Auth のアクセストークンを Web Crypto で確かめる `AccessTokenVerifier`。ES256 だけ通す（HS256・none は null）。alg・kid・署名・exp・iss（`${SUPABASE_URL}/auth/v1`）・aud（`authenticated`）・sub（UUID）を確かめ、だめなら例外ではなく null
- JWKS は `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` から取り、`JWKS_CACHE_TTL_MS` のあいだ覚える。取得の関数は引数 `fetchJwks`（既定は `defaultJwksFetcher`、テストでは使わない）
- まだ `src/index.ts` にはつながない
