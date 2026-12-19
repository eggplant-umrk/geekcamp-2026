# 本物をつなぐ手順書（梅澤用）

上から順にやれば終わるように書いた。分からない所は「（要確認）」と書いてある。

## 0. はじめに

印の意味：

- 【お金】お金がかかるかもしれない所
- 【アカウント】アカウントの操作をする所。梅澤が自分でする（`CLAUDE.md` の 4）

決まり：

- 秘密の値は、`api/.dev.vars`（手元）と Cloudflare の secret（本番）にだけ置く
- ほかには貼らない。チャット・Issue・PR・メモ・スクリーンショットにも貼らない
- `api/.dev.vars` は `.gitignore` に入っている。例の `api/.dev.vars.example` だけが git に上がる
- 使う名前は 6 つ

| 名前 | 何に使うか |
|---|---|
| `ANTHROPIC_API_KEY` | Claude のキー（ほめ文） |
| `GITHUB_TOKEN` | GitHub のトークン（公開リポジトリを読む） |
| `SUPABASE_URL` | Supabase の URL（ログインの確かめ） |
| `DATABASE_URL` | DB の接続文字列（Supabase の接続プーラー） |
| `CONNPASS_API_KEY` | connpass のキー（毎日の取り込み） |
| `ALLOWED_ORIGIN` | 画面の置き場所の Origin（CORS）。本番は Cloudflare Pages の URL の `https://nobishiro-m79.pages.dev`（`https://` から、パスなし）、手元は `http://localhost:5173`。カンマで複数可。秘密ではないが、他と同じく secret で入れる |

日程の注意：12/15（火）23:15〜0:15 は Supabase の保守。その時間は 2-3 の Supabase、3、6 の作業をしない（`docs/plan.md`）。

## 1. 手元の準備

1. wrangler を入れる（`CLAUDE.md` の 10 で了承済み。`api/` の devDependencies に入れる）
   - どこで：リポジトリの一番上
   - コマンド：`pnpm --filter @next-commit/api add -D wrangler`
   - 出たばかりの版なら、1 つ前の版を指定する（例：`wrangler@<1 つ前の版>`）。今の最新の版は（要確認）
   - 確かめ：`api/package.json` の devDependencies に `wrangler` が増えている
2. `api/.dev.vars.example` を `api/.dev.vars` に写す
   - コマンド（`api/` の中で）：`cp .dev.vars.example .dev.vars`（Windows の PowerShell なら `Copy-Item .dev.vars.example .dev.vars`）
   - 確かめ：`git status` に `.dev.vars` が出ない
3. `api/.dev.vars` の 6 つの値は、2 で作りながら入れていく

## 2. 各サービスでの準備

### 2-1. Anthropic（Claude）【お金】【アカウント】

1. Anthropic の Console にログインする
2. 先に、支出の上限を決める
   - どこで：Console の設定の、使った金額の上限（Limits。画面の名前は（要確認））
   - 値：`docs/numbers.md` の「上限」の節を見る。支出の上限の値は、まだそこに書かれていない（要確認。梅澤が決めて、`docs/numbers.md` に書く）
3. API キーを作る
   - どこで：Console の API Keys
   - 入れる名前：`ANTHROPIC_API_KEY`（`api/.dev.vars`）
   - 確かめ：キーの値は表示しない。入れたあとで、6 の手順で Claude が 1 回動くかを見る
4. このアプリは、1 人 1 日 10 回、1 回の出力のトークンに上限がある（値は `docs/numbers.md` の上限）

### 2-2. GitHub のトークン【アカウント】

1. どこで：GitHub の Settings → Developer settings → Personal access tokens
2. 種類：細かく決められる方（Fine-grained）か、classic か。どちらでもよいが、こちらで確かめていない（要確認）
3. 要る権限：公開のリポジトリを読むだけ
   - Fine-grained なら、Resource owner は自分、Repository access は「Public repositories (read-only)」。ほかの権限は付けない
   - classic なら、チェックは 1 つも付けない（付けなくても公開の情報は読める。要確認）
   - 非公開のリポジトリは読まない（コードは公開のリポジトリだけ取る）
4. 入れる名前：`GITHUB_TOKEN`
5. 確かめ：6 の手順で診断が通れば読めている。通らなければ 7 を見る

### 2-3. Supabase【アカウント】

1. プロジェクトを作る（無料の枠で足りるか、費用は（要確認）【お金】）
2. `SUPABASE_URL`
   - どこで：Project Settings → API の Project URL
   - 形：`https://<プロジェクトの名前>.supabase.co`（最後のスラッシュは付けても付けなくてもよい。コードが外す）
   - 入れる名前：`SUPABASE_URL`
3. `DATABASE_URL`
   - どこで：画面の上の Connect → Transaction pooler の接続文字列（2026/12/16 に確かめた）
   - 直接の接続ではなく、プーラーの方を使う（コードは `prepare: false` で、プーラーのトランザクションモード向け）
   - 形：`postgresql://postgres.<プロジェクトの ID>:<パスワード>@aws-<番号>-<地域>.pooler.supabase.com:6543/postgres`。ポートは 6543（プーラー）。ユーザー名は `postgres` だけでなく `postgres.<プロジェクトの ID>`
   - パスワードは、プロジェクトを作るときに決めたもの。接続文字列の `[YOUR-PASSWORD]` の所（角かっこも含めて）だけを置きかえる。行の値全体をパスワードにしない（2026/12/16 に一度そうなった）
   - パスワードは英字と数字だけで作る。2026/12/16 に、パスワードに `%` が入っていたとき `28P01 password authentication failed` になり、英字と数字だけで作り直したらつながった（原因は `%` かもしれないが、確かめていない）。記号を使うときの入れ方は（要確認）
   - 入れる名前：`DATABASE_URL`
4. GitHub ログインを使えるようにする
   1. Supabase：Authentication → Sign In / Providers → GitHub（画面の名前は（要確認））
   2. その画面に出る Callback URL をコピーする（自分で組み立てない）
   3. GitHub：Settings → Developer settings → OAuth Apps → New OAuth App
      - Authorization callback URL に、さっきの Callback URL を貼る
      - Homepage URL は、本番の URL（`https://nobishiro-m79.pages.dev`。`docs/project-facts.md`）を入れる
   4. GitHub に出る Client ID と、作った Client secret を、Supabase の GitHub の欄に入れる
   5. Supabase の Authentication → URL Configuration（画面の名前は（要確認））に、画面の URL を入れる。画面は PKCE の流れで、戻りは `?code=...`（クエリ）。# は付かないので、入れるのは末尾が `/` の URL だけ
      - Redirect URLs：`http://localhost:5173/`（手元）と `https://nobishiro-m79.pages.dev/`（本番）。画面が戻り先に送る値は「今の画面の origin + `/`」で、この 2 つと文字が合っていないと Supabase は Site URL に戻してしまう（要確認）
      - Site URL：本番の `https://nobishiro-m79.pages.dev`。Redirect URLs に無い戻り先のときの行き先になる。手元の URL（`http://localhost:5173`）は Site URL にせず、Redirect URLs にだけ入れる
   6. 画面（`web/`）に入れる公開の値を、`web/.env.local`（手元）と Cloudflare Pages の環境変数（本番。値は梅澤が入れる）に置く。どちらも画面に入っても困らない値
      - `VITE_SUPABASE_URL`：2 の `SUPABASE_URL` と同じ Project URL
      - `VITE_SUPABASE_ANON_KEY`：Project Settings → API の公開用のキー（anon / publishable。画面の名前は（要確認））。`service_role` は絶対に入れない
      - 名前は `web/.env.example` にある（値は書かない）。`VITE_API_MODE=api` のときだけ使う
5. 12/15 23:15〜0:15 は保守なので、この作業を避ける

### 2-4. connpass【アカウント】

1. connpass の API キーを申し込む（申し込みの場所と、承認に何日かかるかは（要確認））
2. 入れる名前：`CONNPASS_API_KEY`（コードは `X-API-Key` の見出しで送る）
3. 決まり：取り込みは 1 日 1 回。利用者の操作のたびには呼ばない（`docs/project-facts.md`）

## 3. DB の表を作る（マイグレーション）

`api/drizzle/` に 5 つある。0000 が `ai_usage`・`diagnoses`・`events`・`saved_praises`、0001 が `ingest_runs`、0002 が `diagnosis_requests`（1 人 1 時間あたりの診断の要求の回数。これが無いと本番の診断が 500 になる）、0003 が 6 つの表の RLS と権限（画面の公開用のキー〈anon〉とログインした人の鍵〈authenticated〉で、表を直接読み書きできないようにする。api は RLS を通らない postgres の役割で入るので、動きは変わらない）、0004 が `diagnosis_attempts`（診断の要求 1 回ぶんの記録。送り直しで 2 回数えない・AI を 2 回呼ばないため。無くても api は記録なしで動く。RLS と権限の外しつき）。

表を足すときは、同じように RLS を付け、anon と authenticated の権限を外す（付け忘れると `api/src/db/rls.test.ts` が落ちる）。

1. `api/.dev.vars` に `DATABASE_URL` を入れておく
2. `drizzle-kit` は `.dev.vars` を自分では読まない（`drizzle.config.ts` は環境変数 `DATABASE_URL` を読む）。そこで、値を打たずに、その場だけ環境変数にする
   - bash の例（`api/` の中で）：
     ```bash
     set -a; . ./.dev.vars; set +a
     pnpm exec drizzle-kit migrate
     ```
   - Windows でも、Git Bash なら上の bash の例のまま流せた（2026/12/16）。PowerShell の書き方は（要確認）。値をコマンドに直接打たない
   - この読み方は `.dev.vars` をシェルの文として読む。値に `#`・空白・`&`・`$`・`;`・`` ` ``・`'`・`"` が入ると、途中で切れたり、別のコマンドとして動いたりする。DB のパスワードは、英字と数字だけで作る（Supabase の画面で作り直せる）。それができないときの読み方は（要確認）。`%` は、シェルで切れなくても、つながらない原因になったかもしれない（確かめていない。上の 2-3 の 3）
3. 0000 から順に流れる。すでに流してあるものは飛ばし、足りないものだけが足される（同じコマンドでよい）
4. 確かめ：Supabase の Table Editor（または SQL Editor で `select table_name from information_schema.tables where table_schema = 'public';`）に、次の 7 つが出る
   - `ai_usage`、`diagnoses`、`events`、`saved_praises`、`ingest_runs`、`diagnosis_requests`、`diagnosis_attempts`
   - drizzle の記録の表（`drizzle` スキーマの `__drizzle_migrations`）も増える。5 つ流したあとは 5 行
   - 0003 のあと：public の 6 つの表に RLS が付き（`pg_class.relrowsecurity`）、`anon`・`authenticated` の表の権限が 0 件（`information_schema.role_table_grants`）
   - DB から `auth.identities` を読めること（`select count(*) from auth.identities;`。数だけを見る。中身は出さない）。問い合わせそのものが失敗する（権限が無いなど）と、本番の診断が 500 になる（`api/src/auth/github-login.ts` の問い合わせの例外が `onError` まで上がる）。読めても本人の行が無いときは 403 `forbidden_login`（コードを読んで書いた。動かしては確かめていない）
   - 2026/12/16 に、本物の DB で 0000・0001・0002 を流し、表 6 つ・記録 3 行・`auth.identities` を読めることを確かめた
   - 2026/12/17 に、本物の DB で 0004 を流した（梅澤の了承）。public の表 7 つがすべて RLS あり、anon・authenticated の表の権限 0 件、drizzle の記録 5 行を、READ ONLY で読んで確かめた
5. 12/15 23:15〜0:15 は避ける

## 4. Cloudflare【アカウント】【お金（要確認）】

1. wrangler でログインする（梅澤が自分でする）：`pnpm exec wrangler login`
2. secret を 6 つ入れる（`api/` の中で、1 つずつ）。値は、聞かれたところで手で打つか貼る。コマンドの後ろに値を付けない（履歴に残るため）
   ```bash
   pnpm exec wrangler secret put ANTHROPIC_API_KEY
   pnpm exec wrangler secret put GITHUB_TOKEN
   pnpm exec wrangler secret put SUPABASE_URL
   pnpm exec wrangler secret put DATABASE_URL
   pnpm exec wrangler secret put CONNPASS_API_KEY
   pnpm exec wrangler secret put ALLOWED_ORIGIN
   ```
   - 最初の `secret put` で、Worker がまだ無いと、作るか聞かれる（要確認）。Worker の名前は `nobishiro-api`（`api/wrangler.jsonc`）
3. 確かめ：`pnpm exec wrangler secret list` に 6 つの名前が出る（値は出ない）
4. Pages（画面）の環境変数
   - どこで：Cloudflare の Pages のプロジェクト → Settings → Variables and Secrets（画面の名前は（要確認））
   - `VITE_API_MODE` = `api`（今は `demo`（発表用の見本）。API をつなぐ段階で `api` に変える）
   - `VITE_API_BASE_URL` = 本番の API の URL（Worker の URL。デプロイしたあとに分かる。秘密の値ではない）
   - `NODE_VERSION` = `24`、build のコマンドなどは `docs/project-facts.md` の表のとおり
   - `VITE_` で始まる値は画面に埋め込まれて公開される。秘密の値は入れない
5. API（Worker）のデプロイは梅澤がする（12/16 の 18 時の予定。後輩が触る 12/18 より前。画面（Pages）は main に入ると自動で作られる。`docs/plan.md`）。デプロイから画面の切り替え・元に戻す方法までの手順は `docs/deploy-steps.md`（`CONNPASS_API_KEY` は今は入れないので、secret は 5 つ）
6. Cron は `api/wrangler.jsonc` に書いてある。毎日 UTC 20:00（日本時間の翌朝 5:00）に 1 回

## 5. 入れたあとに流すコマンド

リポジトリの一番上で、順に。

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm --filter web build
```

- 確かめ：6 つとも、エラー無しで終わる

手元で API を立てる（`api/` の中で）：

```bash
pnpm exec wrangler dev
```

- `api/.dev.vars` の値が使われる
- 出る URL（たいてい `http://localhost:8787`）を控える。実際の番号は（要確認）
- 確かめ：API に要る 5 つ（`CONNPASS_API_KEY` を除く）のうち 1 つでも空だと、全部の道が 503 `misconfigured` を返す。`CONNPASS_API_KEY` は Cron だけで使う

画面を本物につなぐとき：`web/.env.example` を `web/.env.local` に写し、`VITE_API_MODE=api`、`VITE_API_BASE_URL=http://localhost:8787` にして `pnpm dev`。

## 6. 本物で 1 回だけ確かめる

【お金】Claude を使う。上限の回数（1 日 10 回）に数えられる。やり直しは 1 回分に数える。

以下の `$API` は、手元なら `http://localhost:8787`。`$TOKEN` は手順 2 で取るトークン。トークンはシェルの変数に入れ、ファイルや履歴に残さない。`TOKEN=…` と打つと履歴に残るので、`read -rs TOKEN` と打ってから貼り付ける（画面にも出ない）。

1. 生きているか
   ```bash
   curl $API/api/health
   ```
   - 確かめ：`{"status":"ok"}` が返る。ただし、環境変数が欠けていると、ここも 503 になる（全部の道が 503）
2. ログインしてトークンを取る
   - 12/14 から確かめる予定（`docs/plan.md`）。ログインの画面は、まだ作っていない
   - 取り方は（要確認）。たとえば Supabase の GitHub ログインのあとに出るアクセストークン（JWT）を使う
   - 確かめ：次の手順で 401 にならない
3. 診断を 1 回作る（自分の GitHub の login で）
   ```bash
   curl -X POST $API/api/diagnoses \
     -H "Authorization: Bearer $TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"githubLogin":"<自分の login>","interests":["Web"]}'
   ```
   - Claude を 1 回使う
   - 確かめ：返事の `ai.praises` のそれぞれに `evidenceIds` が付いている。その ID が、同じ返事の `evidences` の中に実在する（コードが確かめる。作り直しの 1 回でも直らなければ 502 `ai_failed` になる）
   - 本人の login かどうかを API が確かめるか（他人の login を入れられるか）は（要確認）
4. 2 回目で差分
   - 手順 3 をもう 1 回する（また Claude を 1 回使う）
   - 確かめ：返事の `diff` が、前回との差分になっている。`GET $API/api/diagnoses/latest` でも見られる
5. ネタ帳に保存
   ```bash
   curl -X POST $API/api/notebook \
     -H "Authorization: Bearer $TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"diagnosisId":"<診断の id>","praiseIndex":0}'
   ```
   - 確かめ：`GET $API/api/notebook`（同じ見出し）に出る
6. Cron を 1 回だけ試す【お金（なし。ただし connpass に実際に問い合わせる）】
   - 1 日 1 回の決まりがある。同じ日に 2 回目をやっても、取り込みは動かず skipped になる
   - `wrangler dev` を `--test-scheduled` 付きで立てる：`pnpm exec wrangler dev --test-scheduled`
   - 別の窓で：`curl "http://localhost:8787/__scheduled?cron=0+20+*+*+*"`
   - 確かめ：Supabase の `events` に行が増え、`ingest_runs` に `connpass` の今日の日付が入る
   - 12 秒の待ちが入るので、終わるまで数十秒かかる
   - 手元の `wrangler dev` が本物の DB につながる点は（要確認）

## 7. うまくいかないとき

| 見えたもの | 意味 | 見る所 |
|---|---|---|
| 503 `misconfigured` | 環境変数が欠けている。返事の message は決まった文「サーバーの設定が足りません。管理する人に知らせてください。」で、欠けている名前は出ない（値も出ない） | 欠けている名前は返事に出ないので、`api/.dev.vars` の 5 つ（`ANTHROPIC_API_KEY`・`GITHUB_TOKEN`・`SUPABASE_URL`・`DATABASE_URL`・`ALLOWED_ORIGIN`）が空でないか。空白だけも「無い」になる。本番なら `wrangler secret list` |
| 401 `unauthorized` | トークンが無い・形が違う・確かめに落ちた。message は「ログインしてください。」 | `Authorization: Bearer <トークン>` の形か。期限が切れていないか。`SUPABASE_URL` が、トークンを出した Supabase のものと同じか。X-Debug-User-Id は本番では効かない |
| 502 `github_unavailable` | GitHub から活動を取れなかった。message は「GitHub から活動を取れませんでした。少し待ってから試してください。」（理由の文は返さない） | `GITHUB_TOKEN` の期限と権限。login の綴り。GitHub の障害 |
| 502 `ai_failed` | Claude を呼べなかった、または答えが決まりに合わなかった。message は「AI の呼び出しに失敗しました。少し待ってから試してください。」 | もう 1 回やってみる（1 日 10 回に数えられる）。続くなら、ログを見る（ログの見方は（要確認）。返事には理由は出ない） |
| 502 `ai_invalid` | 書き手の確かめを抜けた答えが、最後の確かめ（`DiagnosisSchema`）で落ちた。ふつうは起きない。message は「AI の答えを診断にできませんでした。少し待ってから試してください。」 | コードの不具合の見込み。起きた時刻と login を控えて、作業のセッションに渡す（返事には理由は出ない） |
| 422 `no_evidence` | 活動の根拠も答えも 0 件。message は「活動の根拠も質問の答えも無いので、診断を作れません。」 | 公開のリポジトリが無い login で、答えも送っていないのではないか |
| 429 `rate_limited` | 1 日 10 回に達した（Claude は呼ばれない）。message は「今日の診断はここまでです。明日また試してください。」 | 翌日（日本時間）に戻る |
| 429 `rate_limited_hourly` | 1 時間あたりの要求の上限（`docs/numbers.md`）に達した（GitHub も Claude も呼ばれない）。message は「短い時間に何度も診断しました。少し時間をおいてから試してください。」 | 次の時間の枠（日本時間の 1 時間ごと）に戻る |
| 403 `forbidden_login` | message は「自分の GitHub アカウントだけ診断できます。」。入れた GitHub の login が、ログインした本人の login と違う。または、本人の GitHub の login を DB（`auth.identities`）から引けなかった（GitHub でログインしていない、など） | 自分の GitHub アカウントの login を入れる。GitHub でログインしているか（Supabase の GitHub ログイン） |
| 400 `invalid_request` | 入力が壊れている。message は決まった文（Zod の文は返さない） | 送った JSON の形（`shared/` の `CreateDiagnosisRequestSchema`） |
| 404 `not_found`・413 `payload_too_large`・500 `internal_error` | 診断や道が無い・入力が大きすぎる（16KB）・想定外の例外。message は `shared/src/error.ts` の決まった文 | 内部の理由は返事に出ない。500 はログを見る |
| 手順 3 の途中で DB のエラー | `DATABASE_URL` が直接の接続になっている、または表が無い | プーラーの文字列か。3 の表の確かめ |

## 秘密の値が写ってしまったら

その場で、古いキーを無効にして作り直す。作り直しも梅澤がする。
