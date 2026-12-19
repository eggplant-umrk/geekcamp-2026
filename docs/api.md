# API の説明（画面を作る人向け）

**正とする形は `shared/` の Zod（`shared/src/`）。この文書と食い違ったら、`shared/` が正しい。**
道の宣言は `api/src/routes/routes.ts`、組み立ては `api/src/app.ts`。機械が読む版は `GET /api/doc`（OpenAPI。手元とテストだけ。本番は出さない）。

## はじめに

- 返事はすべて JSON。エラーも同じ形（下の「エラー」）。
- 道は、下の表の 7 行（`/api/doc` と `/api/openapi.json` は同じ行）。ログインが要らないのは `/api/health`・`/api/questions`・`/api/doc`・`/api/openapi.json` の 4 つだけ（本番では `/api/doc`・`/api/openapi.json` を出さないので、`/api/health`・`/api/questions` の 2 つだけ）。ほかの `/api/*` はログインが先に確かめられる（知らない道も、ログインが無ければ 401）。
- ログインが要る道には、次の見出しを付ける。

  ```
  Authorization: Bearer <Supabase のアクセストークン>
  ```

  トークンが無い・形が違う・確かめに落ちたときは 401。画面（`VITE_API_MODE=api`）は、Supabase の GitHub ログインを PKCE の流れで行い（`web/src/auth/`、Q26）、アクセストークンをメモリと sessionStorage に置いて、`Authorization: Bearer` で送る。タブを開いている間は、使うとき（診断する・質問の画面に入る・タブに戻る）に、切れる 5 分前を過ぎていたら、リフレッシュトークン（メモリにだけ持つ。sessionStorage には置かない）で延ばす（時計で自動に延ばすことはしない）。延ばせない（読み込み直した・鍵が使えない）まま切れた・401 を受けたときは、トークンを捨て、はじめの画面で「ログインが切れました」と知らせて、もう一度ログインしてもらう。質問の画面に入るときにも確かめる（答えを書き始める前に知らせるため）。（要確認：本物の Supabase での動き）
- 送る body は JSON（`Content-Type: application/json`）。大きさの上限は 16KB（超えると 413）。
- ルートの `pnpm dev` は画面（web）だけを立てる（MSW の見本）。api の見本の app は `api/src/local.ts`（`buildApp`。テストと手元用）で、ログインの代わりに見本の利用者に固定される。本物の Bearer を試せるのは本番の入り口だけ。（要確認：手元で本物のトークンを使う手順）

## 道の一覧

| 道 | ログイン | 何をするか |
|---|---|---|
| GET `/api/health` | 要らない | 動いているかを返す |
| GET `/api/questions` | 要らない | AI の短い質問の一覧 |
| GET `/api/doc`・`/api/openapi.json` | 要らない（手元だけ） | OpenAPI の文書（2 つは同じ中身）。本番は出さない |
| POST `/api/diagnoses` | 要る | 診断を作る |
| GET `/api/diagnoses/latest` | 要る | いちばん新しい診断 |
| GET `/api/notebook` | 要る | 話せるネタ帳 |
| POST `/api/notebook` | 要る | ほめた点をネタ帳に保存する |

### GET /api/health

- 送るもの：なし
- 返るもの：200 `{ "status": "ok" }`（`HealthResponseSchema`）
- エラー：なし

### GET /api/questions

診断の前に出す、AI の短い質問。問いはコードで固定してあり、AI は作らない。

- 送るもの：なし
- 返るもの：200 `QuestionListSchema`（例は `shared/examples/questions.json`）

  ```json
  {
    "questions": [
      {
        "id": "q_interest_area",
        "text": "今、いちばん気になる分野は何ですか",
        "answerType": "choice",
        "choices": ["Web", "AI", "ゲーム", "アプリ・スマホ", "セキュリティ", "まだ決めていない"]
      },
      {
        "id": "q_learn_style",
        "text": "新しいことは、どうやって学ぶことが多いですか",
        "answerType": "choice",
        "choices": ["授業", "本・ネットの記事", "動画", "人に教わる", "まず作ってみる"]
      },
      {
        "id": "q_best_work",
        "text": "いちばん力を入れて作ったものは何ですか（GitHub に無くてもよい。一言で）",
        "answerType": "text"
      },
      {
        "id": "q_event_style",
        "text": "どんな場なら出てみたいですか",
        "answerType": "choice",
        "choices": [
          "聞くだけの勉強会",
          "手を動かすハンズオン",
          "人と作るハッカソン",
          "まだ分からない"
        ]
      },
      {
        "id": "q_next_month",
        "text": "これから 1 か月で、やってみたいことは何ですか（一言で）",
        "answerType": "text"
      },
      {
        "id": "q_events_count",
        "text": "これまでに出た勉強会・ハッカソンなどのイベントは、何回くらいですか",
        "answerType": "choice",
        "choices": ["0 回", "1〜2 回", "3〜5 回", "6 回以上"]
      },
      {
        "id": "q_articles_count",
        "text": "書いた記事（Zenn・Qiita・ブログなど）は、何本くらいですか",
        "answerType": "choice",
        "choices": ["0 本", "1〜2 本", "3〜5 本", "6 本以上"]
      }
    ]
  }
  ```

  `q_events_count`・`q_articles_count` の答えは、`answer` の根拠にはならず、`self_report` の根拠（ID は `ev_self_events_attended`・`ev_self_articles`）になる。選んだ幅のいちばん小さい数（`1〜2 回` なら 1、`6 回以上` なら 6）が、レベルのもとの `eventsAttended`・`articles` に入る。本物の記事・イベントの根拠と両方あるときは、大きい方を使う。答えが無いときは 0。

  `answerType` が `text` なら自由に書く問い、`choice` なら `choices` の中から 1 つ選ぶ問い。
  （要確認：上は shared の例。本物の問いの文は `api/src/questions/questions.ts` を見る）
- エラー：なし

### GET /api/doc（と /api/openapi.json）

- OpenAPI 3.0 の文書を返す（200）。`/api/doc` と `/api/openapi.json` は同じ中身。
- 本番（`createProductionApp`）は出さない。ログインなしは 401、ログインしても 404（2026/12/19、点検の ②）。手元の `pnpm dev`・テストでは出す。
- 文書の `paths` には、上の道のうち `/api/doc`・`/api/openapi.json` 以外の 5 つの道が入る。

### POST /api/diagnoses

GitHub の活動などから診断を作る。ログインが要る。時間がかかることがある（AI を呼ぶため）。（要確認：かかる時間の目安）

- 送るもの：`CreateDiagnosisRequestSchema`

  | 欄 | 形 | 決まり |
  |---|---|---|
  | `githubLogin` | 文字列 | 英数字とハイフン、最大 39 文字、先頭はハイフン以外。**ログインした本人の GitHub の login だけ**（大文字小文字は区別しない） |
  | `interests` | 文字列の配列 | 0〜5 個。1 語は 1〜50 文字 |
  | `answers` | 配列（省略できる） | 最大 10 個。1 つは `{ questionId, answerText }`。`answerText` は前後の空白を除いて 1〜200 文字。知らない問い・同じ問いに 2 回・`choice` の問いで選択肢に無い答えは 400 |

  余計な欄を付けると 400（`strictObject`）。

- 付けてよい query：`?requestId=<ID>`（省略できる。`[A-Za-z0-9_-]` の 8〜64 文字）。画面が「診断する」を押すたびに 1 つ作る ID で、落ちて送り直しても同じ ID を使う。api は同じ `requestId` の要求を 2 回数えず（回数の上限）、AI も 2 回呼ばない。body には入れない（body は `CreateDiagnosisRequestSchema` のまま）。形に合わない ID は 400。
  - 同じ `requestId` の前の要求が、AI を呼び始めたあとで止まっていたら 409（`diagnosis_in_progress`）。自動では呼び直さない
  - 画面は、Cloudflare への要求が落ちたとき（Error 1102・つながらない）、同じ `requestId` で 1 回だけ自動で送り直す。それでも落ちたら、`VITE_API_FALLBACK_URL` が設定されていれば、同じ `requestId` で予備の口（Supabase Edge Functions）に 1 回だけ送る（`docs/deploy-steps.md` の 11）。予備の口が受けるのは、この道だけ
- body の例（`shared/examples/diagnosis-request-with-answers.json`）：

  ```json
  {
    "githubLogin": "example",
    "interests": ["web"],
    "answers": [
      { "questionId": "q_interest_area", "answerText": "Web" },
      { "questionId": "q_best_work", "answerText": "友だちと作った時間割アプリ" }
    ]
  }
  ```

- 返るもの：201 `DiagnosisSchema`。例は `shared/examples/some-activity.json`（少し活動がある人）と `shared/examples/freshman-empty.json`（初めての 1 年生）。主な欄：

  | 欄 | 中身 |
  |---|---|
  | `id` / `userId` / `createdAt` | 診断の ID・利用者の ID・作った日時 |
  | `evidences` | コードが作った根拠の一覧 |
  | `level` | コードが決めたレベルと、数えた数（`counts`） |
  | `diff` | 前回との差分。初めての診断は `null` |
  | `eventCandidates` | コードが絞ったイベントの候補。各イベントの `source` は `connpass` か `challenge_board`（取得元。今の本番はチャレンジ掲示板。`id` は `evt_board_…`）。掲示板の件は時刻が分からないので、開始・終了は日本時間の 0 時。`deadline`（締切）は日時・`null`・項目なしのどれでもよい（`shared/src/event.ts`）。締切が過ぎた件は候補から外す（`api/src/events/pick.ts`）。画面は、始まっている件に「締切 ○/○ まで」を出し、締切が無ければ日付を出さない（`web/src/lib/eventTime.ts` の `formatEventWhen`） |
  | `ai` | AI の出力：`praises`（ほめる点。1〜5 個。必ず根拠 ID つき）・`gaps`（5 個まで）・`nextActions`（1〜3 個）・`recommendedEvents`（3 個まで。同じイベントは 1 回）・`model`。文は 300 文字まで（`nextActions` の title は 60、`recommendedEvents` の reason は 200）。URL を含む文は api が弾いて作り直す |

  `ai` が引用する根拠 ID・イベント ID は、必ず `evidences`・`eventCandidates` の中にある。
- エラー：400・401・403・409・413・422・429・502・503・500（下の「エラー」）。

### GET /api/diagnoses/latest

- 送るもの：なし（ログインだけ）
- 返るもの：200 `DiagnosisSchema`（上と同じ）
- エラー：401。診断がまだ無い人は 404 `not_found`（「見つかりませんでした。」）。画面は「まだ診断していない」として扱える。

### GET /api/notebook

- 送るもの：なし（ログインだけ）
- 返るもの：200 `NotebookSchema`（例は `shared/examples/notebook.json`）。`savedPraises` は保存したほめ言葉の配列で、保存が無ければ空。1 つは次の形（短く書いた）：

  ```json
  {
    "id": "sp_1",
    "diagnosisId": "dg_example_active_1",
    "savedAt": "2026-12-01T21:10:00+09:00",
    "praise": { "text": "todo-app を作り始めてから、…", "evidenceIds": ["ev_github_repo_1"] },
    "evidences": [{ "id": "ev_github_repo_1", "kind": "github_repo", "title": "todo-app", "…": "…" }]
  }
  ```

  `evidences` は、ほめ言葉が引用した根拠の写し（面接で根拠を見せられる）。
- エラー：401

### POST /api/notebook

診断のほめた点を 1 つ、ネタ帳に保存する。

- 送るもの：`SavePraiseRequestSchema`

  | 欄 | 形 | 決まり |
  |---|---|---|
  | `diagnosisId` | 文字列 | 保存したいほめた点がある診断の ID（自分の診断だけ） |
  | `praiseIndex` | 整数 | 診断の `ai.praises` の何番目か（0 から） |

  例（`shared/examples/save-praise-request.json`）：`{ "diagnosisId": "dg_example_active_2", "praiseIndex": 0 }`
- 返るもの：201 `SavedPraiseSchema`（保存した）。同じ点がすでに保存してあったときは 200 で、今あるものを返す。
- エラー：400・401・404（診断が無い、他人の診断、または番号のほめた点が無い。どれも同じ 404）・413

## エラー

どの道のどのエラーも、同じ形で返る（`ErrorResponseSchema`）。形・code の一覧・文は `shared/src/error.ts`。

```json
{ "error": { "code": "unauthorized", "message": "ログインしてください。" } }
```

- `message` は**画面にそのまま出せる日本語の文**。内部の理由（例外の文・環境変数の名前など）は入らない。
- 画面は `code` で分岐してもよいが、出す文は `message` をそのまま使う。

| status | code | message（画面に出る文） | 起きるとき |
|---|---|---|---|
| 400 | `invalid_request` | 入力が正しくありません。内容を見直してください。 | body が壊れている・形に合わない |
| 400 | `invalid_answers` | 質問への答えが正しくありません。選び直してください。 | 知らない問い・重なった答え・選択肢に無い答え |
| 401 | `unauthorized` | ログインしてください。 | Bearer が無い・正しくない |
| 403 | `forbidden_login` | 自分の GitHub アカウントだけ診断できます。 | 他人の login。本人の login を引けないときも |
| 404 | `not_found` | 見つかりませんでした。 | 診断が無い・知らない道 |
| 413 | `payload_too_large` | 入力が大きすぎます。 | body が 16KB を超えた |
| 422 | `no_evidence` | 活動の根拠も質問の答えも無いので、診断を作れません。 | 公開の活動が 1 件も無く、質問の答えも無い（答えが 1 つでもあれば、答えだけを根拠に診断する） |
| 429 | `rate_limited` | 今日の診断はここまでです。明日また試してください。 | 1 日の回数の上限（回数は `docs/numbers.md` の上限。日付は日本時間） |
| 409 | `diagnosis_in_progress` | 前に送った診断が、作っている途中で止まったか、まだ作っています。少し待ってから、もう一度「診断する」を押してください。 | 同じ `requestId` の前の要求が、AI を呼び始めたあと（呼んでいる途中か、途中で止まった）。送り直しで AI を 2 回呼ばないため、自動では呼び直さない（「診断する」を押し直すと、新しい要求として数える） |
| 429 | `rate_limited_hourly` | 短い時間に何度も診断しました。少し時間をおいてから試してください。 | 1 時間あたりの要求の上限（値は `docs/numbers.md`。枠は日本時間の 1 時間） |
| 500 | `internal_error` | サーバーでエラーが起きました。少し待ってから試してください。 | 想定外のエラー |
| 502 | `github_unavailable` | GitHub から活動を取れませんでした。少し待ってから試してください。 | GitHub が使えない |
| 502 | `ai_failed` | AI の呼び出しに失敗しました。少し待ってから試してください。 | AI の呼び出しの失敗 |
| 502 | `ai_invalid` | AI の答えを診断にできませんでした。少し待ってから試してください。 | AI の答えが診断の決まりに合わない |
| 503 | `not_implemented` | この機能はまだ使えません。 | 診断を作る処理が付いていない口 |
| 503 | `misconfigured` | サーバーの設定が足りません。管理する人に知らせてください。 | サーバーの環境変数が足りない（全部の道で返る） |

## 画面との関係

取得先は環境変数 `VITE_API_MODE` で選ぶ（`web/README.md`）。

| 値 | どこから取るか |
|---|---|
| `mock`（既定） | MSW の見本。api は要らない |
| `demo` | 発表用の見本。外へ一切問い合わせない |
| `api` | 本物の api/。`VITE_API_BASE_URL` に置き場所を書く（例は `web/.env.example`） |

- 取りに行く処理は `web/src/api/client.ts` にまとまっている。道の名前は `web/src/api/endpoints.ts`（`latestDiagnosis`・`notebook`・`saveNotebookPraise`・`questions`）。
- 型つきの呼び出し口は `createApiClient()`（`hono/client`）。返事は shared の Zod で確かめてから返る。
- エラーの返事のとき、`client.ts` は `ApiError` を投げる。`error.message` が上の表の文（読めない返事・JSON でない返事は「通信に失敗しました。」）なので、**そのまま画面に出せる**。`error.status` と `error.code`（読めなかったときは `undefined`）も持つ。

  ```ts
  try {
    await fetchLatestDiagnosis();
  } catch (error) {
    // ApiError なら message をそのまま出す
    const text = error instanceof Error ? error.message : "通信に失敗しました。";
  }
  ```

- `web/src/api/client.ts` が出している関数は 5 つ。画面（`web/src/pages/`）が使っている（質問の画面が `fetchQuestions`・`createDiagnosis`、診断の結果が `fetchLatestDiagnosis`・`savePraise`、ネタ帳が `fetchNotebook`）。

  | 関数 | 道 | 引数 → 返すもの |
  |---|---|---|
  | `fetchLatestDiagnosis()` | GET `/api/diagnoses/latest` | → `Diagnosis` |
  | `fetchNotebook()` | GET `/api/notebook` | → `Notebook` |
  | `fetchQuestions()` | GET `/api/questions` | → `QuestionList` |
  | `createDiagnosis(request)` | POST `/api/diagnoses`（201） | `CreateDiagnosisRequest`（`githubLogin`・`interests`・`answers`）→ `Diagnosis` |
  | `savePraise(request)` | POST `/api/notebook`（200・201 どちらも成功） | `SavePraiseRequest`（`diagnosisId`・`praiseIndex`）→ `SavedPraise` |

  返事は shared の Zod で確かめてから返す。エラーの返事は `ApiError`（`message` は shared の日本語の文、`status`、`code`）を投げる。
- ログインのトークン：`setAccessTokenProvider(() => トークンまたは null)` で、トークンを返す関数を登録する（取り方は画面の担当が決める。非同期でもよい）。api のときだけ、`Authorization: Bearer <トークン>` が付く。mock・demo では使わない。テストでは `createFetchers(api, getAccessToken)` に直接渡せる。
- `mock` の MSW（`web/src/mocks/handlers.ts`）は 5 本の道に見本を返す（診断を作る・保存は、入力を見ずに 201 で見本を返す）。`demo` は `createDiagnosis`（入力は見ず、次の見本の診断）・`savePraise`・`fetchQuestions` も、外へ問い合わせずに見本で返す。
