# 本番に出す手順書（12/16 の 18 時、梅澤用）

api を Cloudflare Workers に出し、画面（Cloudflare Pages）を本物のモードに切り替える。
出す日は **12/16 の 18 時**（後輩が触る 12/18 より前に出して、確かめておく）。
**2026/12/16 の 18 時に、この手順で出した（梅澤と相談役）。** Worker の URL は `docs/project-facts.md` の「本番の URL（API）」。下の画面の名前は、そのときの実際の画面に合わせて直した
**デプロイ・ログイン・秘密の値を入れるのは、梅澤がする。** 上から順に、1 行ずつ貼って押す。

- 秘密の値（キー・トークン・接続文字列）は、聞かれた所に貼るだけ。コマンドの行に付けない。チャットにも貼らない
- コマンドは PowerShell で打つ（Windows のノートパソコン）
- 画面の名前は、Cloudflare の画面が変わっていることがある。違ったら近い名前を探す（（要確認）と書いた所）
- 数字（無料の枠・大きさ）は `docs/numbers.md` の「本番（Cloudflare）」にある

## 0. 先に決まっていること

| もの | 値 |
|---|---|
| Worker の名前 | `nobishiro-api`（`api/wrangler.jsonc`） |
| 画面の URL | `docs/project-facts.md` の「本番の URL（画面）」（`https://nobishiro-m79.pages.dev`） |
| Worker に入れる秘密の値（5 つ） | `ANTHROPIC_API_KEY`・`GITHUB_TOKEN`・`SUPABASE_URL`・`DATABASE_URL`・`ALLOWED_ORIGIN` |
| 入れないもの | `CONNPASS_API_KEY`（今は使わない。イベントは、チャレンジ掲示板から毎朝取り込む。`docs/project-facts.md` の「イベントの取得元」と `docs/decisions.md`） |
| 使わないもの | Hyperdrive・Workers の有料のプラン（お金がかかるため） |

- 値は、手元の `api/.dev.vars` と同じものを使う。ただし `ALLOWED_ORIGIN` だけは本番の画面の URL にする（手元は `http://localhost:5173`）
- `DATABASE_URL` は、Supabase の接続プーラー（Transaction pooler、ポート 6543）の接続文字列のまま（手元で診断が通ったもの）

## 1. 手元の準備（1 回だけ）

1. PowerShell を開いて、リポジトリへ移る

```powershell
cd C:\Users\v25025vv\work\geekcamp-2026
```

2. 最新の main を取り込む

```powershell
git pull --ff-only origin main
```

```powershell
pnpm install
```

3. api のフォルダへ移る（このあとのコマンドは、すべてここで打つ）

```powershell
cd api
```

## 2. Cloudflare にログインする【ログイン】（押す 1 回）

```powershell
pnpm exec wrangler login
```

- ブラウザが開くので、画面（Pages）と同じ Cloudflare のアカウント（学校のメール）で「Allow」を押す
- 確かめ：次を打って、自分のアカウントの名前とメールが出ればよい

```powershell
pnpm exec wrangler whoami
```

## 3. Worker を出す【デプロイ】（押す 1 回）

```powershell
pnpm exec wrangler deploy
```

- はじめて出すときに「workers.dev のサブドメインを登録するか」と聞かれたら、出てきた案のまま進める（要確認）
- 終わると、Worker の URL が出る（`https://nobishiro-api.<あなたのサブドメイン>.workers.dev`）。**この URL を控える**（秘密の値ではない。あとで画面に入れる）
- この時点では秘密の値が無いので、Worker は 503 を返す。次の 4 で直る

## 4. 秘密の値を 5 つ入れる（貼る 5 回）

1 行ずつ打つ。`Enter a secret value:` と聞かれたら、値を貼って Enter（画面には出ない）。

```powershell
pnpm exec wrangler secret put ANTHROPIC_API_KEY
```

```powershell
pnpm exec wrangler secret put GITHUB_TOKEN
```

```powershell
pnpm exec wrangler secret put SUPABASE_URL
```

```powershell
pnpm exec wrangler secret put DATABASE_URL
```

```powershell
pnpm exec wrangler secret put ALLOWED_ORIGIN
```

- `ALLOWED_ORIGIN` に貼るのは `https://nobishiro-m79.pages.dev`（最後に `/` を付けない）
- 値は、手元の `api/.dev.vars` をメモ帳で開いて写す（`ALLOWED_ORIGIN` を除く）。写したら、メモ帳は保存せずに閉じる
- 確かめ：名前が 5 つ出る（値は出ない）

```powershell
pnpm exec wrangler secret list
```

## 5. Worker を確かめる（打つ 3 回）

`<WorkerのURL>` は、3 で控えた URL に置きかえる。

1. 動いているか：`{"status":"ok"}` が出ればよい（503 なら、4 の名前のどれかが欠けている）

```powershell
curl.exe -s <WorkerのURL>/api/health
```

2. 質問が 7 つ返るか：`"questions":[` で始まる文が出ればよい

```powershell
curl.exe -s <WorkerのURL>/api/questions
```

3. 画面からの呼び出しを許しているか（CORS）：出てきた行の中に `Access-Control-Allow-Origin: https://nobishiro-m79.pages.dev` があればよい（大文字と小文字の違いは気にしない）

```powershell
curl.exe -s -o NUL -D - -X OPTIONS -H "Origin: https://nobishiro-m79.pages.dev" -H "Access-Control-Request-Method: POST" <WorkerのURL>/api/diagnoses
```

## 6. 画面（Pages）を本物のモードに切り替える（入れる 4 つ・押す 1 回）

1. Cloudflare の画面で、Workers & Pages → Pages のプロジェクト（名前は `nobishiro` か `nobishiro-m79`。要確認）→ Settings →「Variables and secrets」を開く
2. 「Production」の環境変数を、次のとおりにする（どれも画面に入る公開の値。秘密の値ではない）

| 名前 | 値 | 今 |
|---|---|---|
| `VITE_API_MODE` | `api` | `demo` から変える |
| `VITE_API_BASE_URL` | 3 で控えた Worker の URL（最後に `/` を付けない） | 新しく足す |
| `VITE_SUPABASE_URL` | 手元の `web/.env.local` と同じ値（`https://` で始まる Supabase の URL） | 新しく足す |
| `VITE_SUPABASE_ANON_KEY` | 手元の `web/.env.local` と同じ値（`sb_publishable_` で始まる公開用のキー） | 新しく足す |
| `NODE_VERSION` | `24` | そのまま |

- 足すときは、「Variables and secrets」の「Add」を押して開く窓で、名前と値を入れ、**窓の中の「Save」を押す**（押さないと入らない）

- `sb_secret_` で始まるキーや service_role のキーは、**入れない**（画面に埋め込まれて公開されるため）
- 1 と 2 は、相談役がブラウザで、値を入れて保存する手前まで進めてもよい。そのときは、梅澤が画面の値を確かめてから「Save」を押す
3. 環境変数は、次に作り直したときに効く。Deployments → いちばん上の Production の行の「Details」→「Manage deployment」→「Retry deployment」を押す
4. 作り直しが「Success」になるまで待つ（数分）

## 7. 画面を確かめる

1. https://nobishiro-m79.pages.dev/ を開く
   - 「GitHub でログイン」が出て、「見本のデータで動きます」が**出ない**（本物のモード）
2. 発表の見本が、今までどおり見本で動く（PR #81）
   - https://nobishiro-m79.pages.dev/?demo=freshman&step=0#/ に「見本のデータで動きます」が出る
   - https://nobishiro-m79.pages.dev/?demo=freshman#/diagnosis がレベル 3（2 → 3）
   - https://nobishiro-m79.pages.dev/?demo=sophomore#/diagnosis がレベル 4（3 → 4）
3. 本物の診断を 1 回流す（相談役が画面から。お金がかかる 1 回）
   - GitHub でログイン →「診断を始める」→ 質問に答える →「診断する」→ 結果が出る
4. 本物の診断 1 回の CPU の時間を見る（無料のプランは 1 回 10 ms まで。`docs/numbers.md` の「本番（Cloudflare）」）
   - Cloudflare の画面で、Workers & Pages → `nobishiro-api` → Metrics を開く
   - 「CPU time P99」（CPU の時間の、遅い方から 1% の値）で、診断を流した時刻の値を見る。表に出るまで時間がかかることがある（12/16 は、出したその日のうちには数が出なかった）
   - 見た値は、リーダーに知らせる（`docs/numbers.md` に実測として書く）。10 ms を大きく超えていたら、8 の「1102」の行のとおりにする

## 8. うまくいかないとき

| 見えたこと | 考えられること | すること |
|---|---|---|
| `/api/health` が 503 | 秘密の値が欠けている（返事には名前が出ない） | `pnpm exec wrangler secret list` で 5 つあるか見る。欠けた名前を 4 のとおり入れ直す |
| 画面で「ログインできませんでした」 | Supabase の戻り先に本番の URL が無い | Supabase の Authentication → URL Configuration の Redirect URLs に `https://nobishiro-m79.pages.dev/` があるか（`docs/setup-keys.md` の 2-3） |
| 画面で通信のエラー（CORS） | `ALLOWED_ORIGIN` の値が違う | 5 の 3 を流す。`https://` から、最後の `/` なしで入れ直す |
| 診断で 1102（Worker exceeded resource limits） | 無料のプランの CPU の時間を超えた | すぐ 9 で画面を見本に戻し、リーダーに知らせる（有料に変えるかは梅澤が決める） |
| 診断で 502「AI の呼び出しに失敗しました」 | Claude のキー・支出の上限 | Claude Console の使用量と上限を見る |

## 9. 元に戻す

### 画面（Pages）を見本のモードに戻す（いちばん早い。発表の前に困ったらこれ）

1. Settings →「Variables and secrets」の Production で、`VITE_API_MODE` を `demo` に戻す（ほかの 3 つは残してよい）。窓の中の「Save」を押す
2. Deployments → いちばん上の Production の行の「Details」→「Manage deployment」→「Retry deployment」
3. https://nobishiro-m79.pages.dev/ に「見本のデータで動きます」が出れば戻った

- もっと早く戻すなら：Deployments で、切り替える前の Production の行 →「…」→「Rollback to this deployment」（要確認）

### Worker を前の版に戻す

- **はじめて出した日（12/16）は使わない。** 3 のデプロイと 4 の `secret put` のたびに版が増えるので、1 つ前の版は「秘密の値が 1 つ欠けた版」になり、戻すと 503 になる。はじめての日に困ったら、上の「画面を見本のモードに戻す」だけをする
- 2 回目より後のデプロイで、新しい版が悪いときに使う

```powershell
pnpm exec wrangler rollback
```

- 1 つ前の版に戻る（理由を聞かれたら、短く書いて Enter）。どの版があるかは次で見られる

```powershell
pnpm exec wrangler deployments list
```

- Worker を消す必要は無い。画面を見本に戻せば、Worker は呼ばれない

## 10. 梅澤がする操作の数

| 種類 | 数 | どこ |
|---|---|---|
| ブラウザで押す（ログインの許可） | 1 | 2 |
| コマンドを打つ（貼って Enter） | 13 | 1（4 つ）・2（2 つ）・3（1 つ）・4（6 つ） |
| 秘密の値を貼る | 5 | 4 |
| Pages の画面で値を入れる | 4 | 6 |
| Pages の画面で押す（作り直し） | 1 | 6 |

- 5（Worker の確かめ）と 7（画面の確かめ）は、URL が分かれば、相談役やリーダーが代わりにできる
- 11（予備の口）の梅澤の操作：ログインの許可 1 回（11-1）・秘密の値を貼る 3 つ（11-2。`ANTHROPIC_API_KEY`・`GITHUB_TOKEN`・`DATABASE_URL`）と `ALLOWED_ORIGIN` を 1 つ入れる・Pages で保存と作り直しを押す（11-5）

## 11. 予備の口（Supabase Edge Functions。2026/12/17 に足した）

ふだんは Cloudflare の Worker が診断を作る。画面が Cloudflare に 2 回送っても落ちた（CPU の上限の Error 1102・つながらない）ときだけ、画面が同じ要求をもう 1 回、予備の口に送る。

- 予備の口が受けるのは、診断を作る `POST /api/diagnoses` だけ。ほかの道は 404
- 中身は Cloudflare と同じ `api/src/` のコード（入口だけ `api/src/edge.ts` と `supabase/functions/nobishiro-fallback/index.ts`）。回数の上限・全員の上限・同じ要求を 2 回数えない記録は、同じ DB で数える
- どちらで答えたかは、1 行のログの `servedBy` と、DB の `diagnosis_attempts.served_by`（`cloudflare` か `supabase`）に残る
- 置き場所（秘密の値ではない）：`https://frelvpcphsualomihkzc.supabase.co/functions/v1/nobishiro-fallback`
- 予備の口の画面のログは、Supabase の画面の Edge Functions → nobishiro-fallback → Logs（要確認）
- 予備の口も落ちたら、画面は今までのエラーの画面（通信に失敗しました）を出す
- 救えない場面：Cloudflare が AI を呼んでいる途中で落ちたときは、予備の口は 409（`diagnosis_in_progress`）を返す。AI を 2 回呼ばない決まりのため（少し待って押し直せば、前の結果か新しい診断になる）
- 予備の口にも CPU の時間などの上限がある（Cloudflare の無料の枠より広い）。数字は `docs/numbers.md` の「予備の口（Supabase Edge Functions）の上限」

### 11-1. Supabase にログインする【ログイン】（梅澤。押す 1 回）

リポジトリのいちばん上のフォルダで打つ。ブラウザが開くので、許可を押す。

```powershell
pnpm dlx supabase login
```

### 11-2. 秘密の値を入れる【貼る】（梅澤）

Supabase の画面で、プロジェクト nobishiro → Edge Functions → Secrets（要確認）を開き、次の名前で足す。値は Cloudflare の Worker に入れたものと同じ。

| 名前 | 値 | 秘密か |
|---|---|---|
| `ANTHROPIC_API_KEY` | Claude の API キー | 秘密（梅澤が貼る） |
| `GITHUB_TOKEN` | GitHub のトークン | 秘密（梅澤が貼る） |
| `ALLOWED_ORIGIN` | `https://nobishiro-m79.pages.dev` | 秘密ではない |
| `DATABASE_URL` | Worker と同じ接続文字列（Transaction pooler、ポート 6543） | 秘密（梅澤が貼る） |

- `SUPABASE_URL` は、Supabase が Edge Functions に自分で入れるので、足さなくてよい（足そうとしても、`SUPABASE_` で始まる名前は入れられない）
- **`DATABASE_URL` は入れる（おすすめ）。** Supabase が自分で入れる `SUPABASE_DB_URL` もあり、`DATABASE_URL` が無いときはそちらを使う作りにしてある。ただ、公式の文書（https://supabase.com/docs/guides/functions/secrets ）には、`SUPABASE_DB_URL` が直接の接続（5432）かプーラー（6543）かが書いていない。文書は、エッジ関数からは Transaction pooler（6543）をすすめている（https://supabase.com/docs/guides/database/connecting-to-postgres ）。そこで、Worker と同じ、手元と本番で通ったプーラーの文字列を使う
- api の接続は `prepare: false`（`api/src/db/client.ts`）なので、プーラーでも直接でも動く
- DB のパスワードを作り直したときは、Worker の `DATABASE_URL` と、ここの `DATABASE_URL` の両方を入れ直す（`SUPABASE_DB_URL` が自動で変わるかは、文書に書いていない）

### 11-3. 予備の口を出す【デプロイ】（リーダー。梅澤の了承のあと）

```powershell
pnpm --filter @next-commit/api run build:edge
```

```powershell
pnpm dlx supabase functions deploy nobishiro-fallback --project-ref frelvpcphsualomihkzc --no-verify-jwt --use-api
```

- 1 つ目で `supabase/functions/nobishiro-fallback/bundle.mjs` ができる（commit しない）
- `--no-verify-jwt`：ログインの確かめは、Cloudflare と同じく api のコードがする（Supabase の門で確かめると、CORS の下調べが通らないため）

### 11-4. 予備の口を確かめる（リーダー）

```powershell
curl.exe -s -i -X OPTIONS https://frelvpcphsualomihkzc.supabase.co/functions/v1/nobishiro-fallback/api/diagnoses -H "Origin: https://nobishiro-m79.pages.dev" -H "Access-Control-Request-Method: POST"
```

- `Access-Control-Allow-Origin: https://nobishiro-m79.pages.dev` が返れば、CORS は合っている
- ログインなしの `POST` が 401、`/api/health` が 404 になること

### 11-5. 画面に予備の口を教える（梅澤が保存を押す）

Pages の Settings →「Variables and secrets」→「Add」で、次を 1 つ足し、窓の中の「Save」を押す。そのあと Deployments の Production の行の「Details」→「Manage deployment」→「Retry deployment」で作り直す（6 と同じ）。

| 名前 | 値 |
|---|---|
| `VITE_API_FALLBACK_URL` | `https://frelvpcphsualomihkzc.supabase.co/functions/v1/nobishiro-fallback`（最後に `/` を付けない） |

- 相談役がブラウザで、入力の手前まで進めてもよい（梅澤が確かめて保存を押す）

### 11-6. 元に戻す

- **画面が予備の口を使わないようにする（いちばん早い）**：Pages の `VITE_API_FALLBACK_URL` を消して（または空にして）、作り直す。画面は Cloudflare に 2 回送るだけになる（今までどおり）
- 予備の口そのものは、残しておいても、画面から呼ばれなければ動かない。消すとき（`supabase functions delete`）は、先に梅澤に聞く
- Cloudflare の Worker は、予備の口を足しても何も変わらない

### 11-7. 手元で、予備に切り替わるかを確かめる（偽の Claude。2026/12/17 にした）

本物の Claude・本物の DB・本物の GitHub は使わない。リポジトリに入れないスクリプトで、次の 2 つの口を手元に立てた。

- 8788（落ちる Cloudflare の代わり）：`POST /api/diagnoses` だけ、Error 1102 の形の 503（HTML）を返す。ほかの道は見本の app に流す
- 8789（予備の口の代わり）：`/nobishiro-fallback/api/diagnoses` だけを受け、見本の app（偽の Claude）で診断を作る

画面は、次の値で 5174 に立てた（いつもの 5173 は止めない）。

```powershell
$env:VITE_API_MODE="api"; $env:VITE_API_BASE_URL="http://localhost:8788"; $env:VITE_API_FALLBACK_URL="http://localhost:8789/nobishiro-fallback"; pnpm --filter web exec vite --port 5174 --strictPort
```

- この 1 行は、打ったシェルに環境変数を残す。ほかの画面（`pnpm dev`）は、新しいシェルで立てる
- 再現するときは、同じ形の小さな口を 2 つ立てる（上の 8788・8789 の説明のとおり。スクリプトはリポジトリに入れていない）
- ログインは、そのタブの sessionStorage（`nobishiro.auth.session`）に試し用のトークンを置いて通した。手元の 2 つの口は見本の利用者に固定で、トークンを見ない

結果（2 回流して、2 回とも同じ）：

| 順 | 送り先 | requestId | 結果 |
|---|---|---|---|
| 1 | 8788（Cloudflare の代わり） | 同じ（送り直しでも変わらない） | 503 |
| 2 | 8788（送り直し） | 同じ | 503 |
| 3 | 8789（予備の口） | 同じ | 201。画面に診断の結果が出た |

- 予備の口の返事を 6 秒遅らせた回で、待ち時間の画面に「予備の道から、もう一度送っています」が出た
- 予備の口も落ちたとき・決まったエラーで予備に送らないことは、テスト（`web/src/api/resend.test.ts`）で確かめた。画面では試していない
