# api/

Hono API を置く場所。Cloudflare Workers で本番に出している（URL は `docs/project-facts.md`）。担当は梅澤。

- 入り口は `src/worker.ts`（`wrangler.jsonc` の main）。default export が Workers の `{ fetch, scheduled }`（本番）。`src/index.ts` は手元・テスト・web/ の型用で、同じ default export を書き出し直している
- データの形は `shared/` の Zod を使う。ここに同じ形を書き直さない
- 道ごとの説明（送るもの・返るもの・エラー）は `docs/api.md`。機械が読む版は `GET /api/doc`（手元とテストだけ。本番は出さない。下の「公開の道」）
- デプロイの設定は `wrangler.jsonc`（デプロイとログインは、先に梅澤に聞く）。秘密は `wrangler secret put` で入れ、値は書かない

## 本番の入り口（`src/worker.ts`・`src/production.ts`）

- default export は `{ fetch(request, env, ctx), scheduled(controller, env, ctx) }`。`createProductionApp(env)` が env から本物の部品（Drizzle の保存・DB の回数の上限・本物の Claude・本物の GitHub・本物の Supabase の確かめ）を組み立てる。DB の接続はリクエストごとに作る
- 環境変数（名前だけ）：`ANTHROPIC_API_KEY`・`GITHUB_TOKEN`・`SUPABASE_URL`・`DATABASE_URL`・`ALLOWED_ORIGIN`・`CONNPASS_API_KEY`（取り込みだけ）。欠けていたら見本に戻らず、全部の道で 503（`code: misconfigured`、足りない名前だけ。値は出さない）。scheduled は欠けていれば投げる
- `buildApp`・`app`・`AppType` は見本のメモリで動く手元・テスト用（web/ の型とテストが使う）。本番の default export では使わない
- 手元で動かすときは `api/.dev.vars.example` を `api/.dev.vars` に写して値を入れる（git に上げない）。Cron は 1 日 1 回（UTC 20:00 = 日本時間 05:00、`wrangler.jsonc`）
- マイグレーションは `drizzle/0000`〜`0004`（5 つ）。本物の DB に流し済み（経緯と確かめは `docs/setup-keys.md`）
- 予備の口：Cloudflare が落ちたときだけ、画面が `POST /api/diagnoses` を Supabase Edge Functions（`src/edge.ts`、`supabase/functions/nobishiro-fallback`）に送り直す。中身は同じ `src/` のコード。詳しくは `docs/deploy-steps.md` の 11

## エラーの返事

- どのエラーも `{ error: { code, message } }`。形・code の一覧・決まった日本語の文（`ERROR_MESSAGES`）・HTTP の状態（`ERROR_STATUS`）は `shared/src/error.ts` にあり、api は `errorResponse(code)` で返す（文を api に書き直さない）
- 内部の理由（Zod の文・例外の文・環境変数の名前）は返さない。400 は決まった文、知らない道の 404（`notFound`）と 500（`onError`）も同じ形。ログインの中間処理の順番は変えていない（公開の 3 本以外の `/api/*` はログインが先）
- 診断の途中のエラーは `new DiagnosisError(code)`（状態は code から決まる）。新しい code を足すときは `shared/` の `ERROR_CODES`・`ERROR_MESSAGES`・`ERROR_STATUS` を先に直す

## 保存の口（`src/store/`）

- `index.ts`：診断の保存の口 `DiagnosisStore`（`getLatest`・`save`・`getNotebook`）と、メモリの実装 `createMemoryStore`。本番は Drizzle（`drizzle.ts`）
- `events.ts`：イベントの保存の口 `EventStore`（`upsertEvents`・`listEvents`）とメモリの実装。同じ `source` と `sourceEventId` は上書きする。connpass の毎日の取り込みがこれを使う
- `rows.ts`：DB の行 ⇔ `shared/` の形をつなぐ純粋な関数。行から戻すときは、必ず `shared/` の Schema で確かめる
- `drizzle.ts`：上の 2 つの Drizzle の実装（`createDrizzleDiagnosisStore`・`createDrizzleEventStore`）。db は引数で受け取る。接続や環境変数は扱わない。本番の入り口（`production.ts`）が使う

## イベントの毎日の取り込み（`src/ingest/`）

- 取得元は環境変数 `EVENTS_SOURCE` で選ぶ：`challenge_board`（無ければこれ）か `connpass`。どちらか一方だけが動く。知らない値は投げる。どちらも Cron（`index.ts` の `scheduled`、1 日 1 回）の中だけで読み、利用者の操作では読まない。`wrangler.jsonc` と、Cron の時刻は変えていない
- チャレンジ掲示板（`src/ingest/challenge-board.ts`・`src/events/challenge-board.ts`）：`https://challenge-board-friends.vercel.app/items.json`（`CHALLENGE_BOARD_EVENTS_URL` で変える。秘密ではなく、コードの既定値で動く）を 1 回 GET する。返事は 2,000,000 文字まで・10 秒で時間切れ・保存は 200 件まで（`docs/numbers.md`）。最上位の形（`version: 1` と `items` の配列）が違えば投げて、DB は変えない。1 件の形が合わない件だけ飛ばして数える。取る kind・入れない件・対応表は `docs/decisions.md` と Q35・Q36。前回の実行日は `ingest_runs` の `challenge_board`
- 終わったイベントを消す作りは、connpass にも掲示板にも無い（Q37）
- health の「要る 5 つ」には、`EVENTS_SOURCE`・`CHALLENGE_BOARD_EVENTS_URL` を足していない
- **出し方**：main に入っても、Worker は自動では本番に出ない。梅澤が `wrangler deploy` を打つまでは古いまま。なので、本番で初めて取り込まれるのは、出し直したあとの朝 5 時（日本時間）になる
- **朝 5 時より前に手元で試す方法**（試すのは梅澤。手元の DB に書く）：`api/.dev.vars` に `DATABASE_URL` などを置いたうえで、api のフォルダで `pnpm exec wrangler dev --test-scheduled --port 8788` を立て、別の画面で `curl "http://localhost:8788/__scheduled?cron=0+20+*+*+*"` を打つと、Cron が 1 回動く（cron の値は `wrangler.jsonc` の `0 20 * * *` に合わせる）。**`.dev.vars` の `DATABASE_URL` が本物の DB なら、本物の events に書き込む**ので、先に何を指しているか確かめる。同じ日の 2 回目は skipped になる（`ingest_runs`）。8787 は手元の api が使うので、別のポートにする
- 古い画面と新しい api、新しい画面と古い api：Event の `source` を広げたので、古い画面に `challenge_board` のイベントが届くと読めない可能性がある。Pages（画面）が先、Worker があとで出せば、その組み合わせは起きない

## connpass の毎日の取り込み（`src/ingest/connpass.ts`）

- `runConnpassIngest`：Cloudflare の Cron Triggers から呼ぶ（`index.ts` の `scheduled`）。1 日 1 回（日本時間の日付で、今日もう走っていたら何も取らずに skipped）
- connpass へのリクエストの間は 12 秒以上あける（`REQUEST_INTERVAL_MS`）。1 回の実行は 5 リクエストまで（`MAX_REQUESTS_PER_RUN`）
- 失敗したページがあっても、その日の実行は済みとして記録する（翌日まで取らない）
- 取得は 2 種類：見本の JSON を返す偽の取得（`createFixtureConnpassFetcher`）と、本物の `createConnpassApiFetcher`（`https://connpass.com/api/v2/events/` を呼び、`CONNPASS_API_KEY` を `X-API-Key` で送る。fetch は引数で差し替え）。本番の scheduled は本物の取得と Drizzle の保存を使う
- 前回の実行日は DB の `ingest_runs`（source ごとに 1 行）に置く（`createDrizzleIngestRunLog(db, source)`）。保存 0 件の日も残り、記事の取り込みとは混ざらない

## ログインの口（`src/auth.ts`）

- `AuthPort`：リクエストから利用者の ID を返す口。`createDebugAuth`（手元用）・`createFixedUserAuth`（本番の入り口）に加えて、`createBearerAuth(verifier)` がある
- `AccessTokenVerifier`：アクセストークン（Supabase Auth の JWT）を確かめる口。通れば `{ userId }`、だめなら `null`。本物は `createSupabaseJwtVerifier`（`src/auth/supabase-jwt.ts`。下の「本物の JWT の確かめ」）。偽物の `createFakeAccessTokenVerifier` はテストと手元用
- `createBearerAuth`：`Authorization: Bearer <token>` だけを見る。無い・形が違う・確かめに落ちたら 401（`code: unauthorized`）。`X-Debug-User-Id` は見ない
- 本番の入り口は `createBearerAuth` ＋ 本物の Supabase の確かめだけ。`X-Debug-User-Id` は見ない
- 診断できる GitHub の login は、ログインした本人のものだけ。本人の login は `src/auth/github-login.ts` の `GithubLoginResolver` で引く。トークンの claims（`user_metadata` は本人が `updateUser` で書き換えられる）からは取らない。本番は DB の `auth.identities`（`provider = 'github'` の `identity_data->>'user_name'`）から引き、入力と違うか引けなければ 403 `forbidden_login`。**要確認（本物の Supabase で）**：`updateUser` で `user_metadata.user_name` を変えても、この値が変わらないこと。見本・手元は resolver なしで、確かめない

## Claude の書き手（`src/ai/`）

- `client.ts`：`createAnthropicClient(env)`。キーは引数の `env.ANTHROPIC_API_KEY` から読む（`process.env` は読まない）。無ければ、キーの値を含まない文でエラー
- `praise.ts` の `createPraiseWriter` に、この client と `UsageLimiter` を渡す。モデルは `claude-sonnet-5-5`、構造化出力はツール `submit_praise`。system とツールにプロンプトキャッシュの印（`cache_control: ephemeral`）を付けている
- 上限は 1 人 1 日 10 回（作り直しも数える）・出力の上限（値は `docs/numbers.md` の上限と同じ）。超えたら Claude を呼ばない
- 本番の入り口（`production.ts`）につないである（DB の `UsageLimiter` と組む）

## GitHub の本物の取得（`src/sources/github.ts`）

- `fetchGithubRepositories(login, { env, fetch })`：GitHub GraphQL を呼び、`githubResponseToEvidences` がそのまま受け付ける返事を返す。`fetch` は引数で差し替えられる（既定は `globalThis.fetch`）
- トークンは `env.GITHUB_TOKEN` から読む（値は書かない・ログやエラーに出さない）。無ければエラー
- commit は、作者を問わず既定の枝の全部を数える（Q28。2026/12/16 に Q14 から変更。AI が作った commit も入る）。呼び出しは 1 回で、`history { totalCount }` で取る
- `errors` を含む返事・HTTP が 200 でない返事はエラー。`ActivitySource` の github の部分に使う形で。本番の入り口（`production.ts`）でつないである。診断では Zenn・Qiita は取らず空にしている（`production.ts`）

## 本物の JWT の確かめ（`src/auth/supabase-jwt.ts`）

- `createSupabaseJwtVerifier({ env: { SUPABASE_URL }, now, fetchJwks?, jwks? })`：Supabase Auth のアクセストークンを Web Crypto で確かめる `AccessTokenVerifier`。ES256 だけ通す（HS256・none は null）。alg・kid・署名・exp・iss（`${SUPABASE_URL}/auth/v1`）・aud（`authenticated`）・sub（UUID）を確かめ、だめなら例外ではなく null
- JWKS は `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` から取り、`JWKS_CACHE_TTL_MS` のあいだ覚える。取得の関数は引数 `fetchJwks`（既定は `defaultJwksFetcher`、テストでは使わない）
- 取得に失敗し続けたとき、古い鍵を使い続けてよいのは `JWKS_MAX_STALE_MS`（1 時間）まで。過ぎたら null
- 本番の入り口（`production.ts`）につないである

## 守りの点検で直したこと

- 診断の要求の 1 時間の上限（`src/diagnosis/hourly-limit.ts`）：1 人 1 時間あたりの回数（値は `docs/numbers.md` の上限）。ログインと入力の確かめ（401・400・403）のあと、GitHub を呼ぶ前に 1 回数え、超えたら 429 `rate_limited_hourly`（「短い時間に何度も診断しました。少し時間をおいてから試してください。」。1 日の上限と書き手の上限は `rate_limited` のまま）で GitHub も DB の重い読みもしない。根拠が 0 件の 422・GitHub の 502 になる要求も数える。枠は日本時間の 1 時間（`2026-12-13T09` の形）。本番は `diagnosis_requests` 表（主キー `user_id`・`hour_jst`）に、1 本の `insert ... on conflict do update`（`count < 上限` のときだけ足す）で数えるので、同時に来ても超えない。`createProductionApp` は `ProductionRunnerDeps`（型）で渡し忘れを防ぐ。見本・手元は渡さず、上限なし。古い行は消していない（数が増えたら消す作業を足す）。本物の DB での動きは未確認
- 回数の上限は、GitHub を呼ぶ前に見る。`UsageLimiter.hasRemaining`（数えずに残りだけ見る）を足し、runner の最初で残りが無ければすぐ 429 `rate_limited`
- 公開の道（health・questions。手元とテストでは doc・openapi も。本番は `exposeDoc: false` で出さず、`production.ts` で指定）以外の `/api/*` は、入力を読む前にログインを確かめる（`app.ts` の中間処理。付け忘れても 401）。body は `MAX_BODY_BYTES`（16KB）まで、超えたら 413。`githubLogin` は GitHub の形（英数字とハイフン・39 文字まで・先頭はハイフン以外）、`interests` の 1 語は 50 文字まで（`shared/src/api.ts`）
- 502 の `ai_failed`・`ai_invalid` は決まった日本語の文だけ返す。中の理由は利用者には返さない（ログには「理由の種類」だけ出す。下の「ログに残すもの・残さないもの」）
- 時間切れ：GitHub と JWKS の取得は 5 秒、Claude は 30 秒。JWKS の取得中は Promise を共有し、同時の取りに行きを 1 つにまとめる
- Supabase の匿名サインイン（`is_anonymous: true`）はログイン扱いにしない（null）
- 保存したほめ言葉の ID は `crypto.randomUUID` から作る（`sp_` ＋ ハイフンを除いた UUID）

## CORS（`src/cors.ts`）

- 本番は環境変数 `ALLOWED_ORIGIN`（Cloudflare Pages の URL。カンマで複数可。前後の空白と末尾の `/` は取る）の Origin だけ許す。`*` にしない。欠けている（`*` だけも同じ）と、全部の道で 503 `misconfigured`
- 許さない Origin には許可の見出しを付けない（プリフライトでも）。許す見出しは Authorization・Content-Type、メソッドは GET・POST・OPTIONS。Bearer で Cookie を使わないので credentials は付けない
- 中間処理はログインの確かめより前。OPTIONS はそこで 204 を返すので 401 にならない
- 手元（`buildApp`・`local.ts`）は `LOCAL_ALLOWED_ORIGINS`（`http://localhost:5173`・`http://127.0.0.1:5173`）

## ログに残すもの・残さないもの（`src/request-log.ts`）

- 1 回の呼び出しごとに 1 行、JSON を `console.log` する（Workers のログに出る）。いちばん外側の中間処理なので、OPTIONS・ログイン前の 401 も 1 行出る。返事に `X-Request-Id` を付ける（`cf-ray` があればそれ、無ければ `crypto.randomUUID`）
- 残すもの：`type`・`requestId`・`method`・`path`（パスだけ）・`durationMs`・`status`・エラーなら shared の `errorCode`。知らない道は 40 文字で切る。Cron は `type: "scheduled"`・`kind`・`durationMs`・`status`・`requests`・`saved`・`failed`
- 残さないもの：Authorization・Cookie などの見出し、body、クエリ、userId、GitHub の login、IP、User-Agent、エラーの中身の文、キー・トークン・接続文字列
- 失敗の理由（`src/failure-log.ts`）：AI・GitHub・ログインの鍵・設定の不足で失敗したとき、要求の行とは別に 1 行（`type: "failure"`・同じ `requestId`・`area`・`reason`）を同じ出力先に出す。`reason` は決まった短い文字列だけ（`FAILURE_REASON_PATTERN` に合わないものは、中身を出さず `unknown`）。利用者に返す文・状態は変えない
  - `claude_http_<状態コード>`・`claude_timeout`・`claude_request_failed`・`claude_invalid_output`（AI の答えが形・根拠 ID・イベント ID の確かめに落ちた）
  - `github_http_<状態コード>`・`github_timeout`・`github_connect_failed`・`github_bad_json`・`github_bad_shape`・`github_graphql_errors`・`github_unknown`
  - `jwks_fetch_failed`（ログインの鍵を取れなかった。古い鍵で通った場合も出る）
  - `env_missing:<名前>`（足りない環境変数の名前だけ。値は出さない。名前は `API_ENV_NAMES` のものだけ）
  - `praise_level_mention`・`praise_json_key`（`type: "notice"`・`area: "praise"`。診断は通ったが、AI の文が決まりを守っていなかった：ほめる点にレベルの数や上がり下がりの説明がある／JSON の項目名が文に出た。弾かず、作り直しにも回さない。文の中身は出さない。`src/ai/text-checks.ts`）
  - 状態コードは数字だけ。エラーの文（message）・SDK のエラーの本文・GitHub や Claude の返事の中身は、渡さないし出さない。根拠が 0 件の 422 と上限の 429 は、失敗の理由が無いので出さない
  - 仕組み：request-log の中間処理が、要求（`Request`）に出力口を結びつける。`app.ts` の `onError`（`DiagnosisError` の `reason`）とログインの確かめ（`auth.ts`）が、その要求の口に理由を渡す
- `createApp` の `requestLog`（出力先）を渡したときだけ出る。本番（`production.ts`）は `consoleLogSink` を渡す。テストは偽の出力先を渡す
