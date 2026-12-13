# 画面の一覧

`web/` の画面ごとに、何を見せるか・どのデータを使うか・今は見本か本物かをまとめる。
画面を足したり、API につないだりしたら、ここも直す。

- 画面は 3 つ（2026/12/6 の時点）。中身は仮で、見た目は作り込んでいない（見た目はあいらが作る）
- データの形は `shared/` の Zod。取りに行く処理は `web/src/api/` にまとめてある
- 見本のデータは `web/src/mocks/` にあり、開発中（`pnpm dev`）だけ MSW が返す
- API の道（パス）は仮に決めたもの。本物の `api/` はまだ無い

| 画面 | URL | ファイル | 何を見せるか | どの API の、どのデータを使うか | 見本か本物か | 写真 |
|---|---|---|---|---|---|---|
| はじめの画面 | `#/` | `web/src/pages/StartPage.tsx` | 作品名、一言の説明、「GitHub でログイン」のボタン（押しても今は何も起きない） | 使わない | データなし（ログインはまだ作っていない） | `docs/screens/01-start.png` |
| 診断の結果 | `#/diagnosis` | `web/src/pages/DiagnosisPage.tsx` | レベル、ほめた点とその根拠、足りない所、次にやること（1〜3）、おすすめのイベント | `GET /api/diagnoses/latest`（形は `DiagnosisSchema`）。使うのは `level`・`diff.previousLevel`・`ai.praises`・`evidences`・`ai.gaps`・`ai.nextActions`・`ai.recommendedEvents`・`eventCandidates` | 見本（`web/src/mocks/diagnosis.json`） | `docs/screens/02-diagnosis.png` |
| 話せるネタ帳 | `#/notebook` | `web/src/pages/NotebookPage.tsx` | 保存したほめ言葉の一覧（保存した日、ほめ言葉、その根拠） | `GET /api/notebook`（形は `NotebookSchema`）。使うのは `savedPraises` の `savedAt`・`praise.text`・`evidences` | 見本（`web/src/mocks/notebook.json`） | `docs/screens/03-notebook.png` |

## まだ無いもの

- 質問に答える画面（`#/questions` などは未定）。作るときは次のとおり（2026/12/13、Q24 で問いを A 組の 5 つにした）
  - 使う API：`GET /api/questions`（形は `QuestionListSchema`）で問いを取り、`POST /api/diagnoses` の `answers` に答えを入れて送る（`fetchQuestions`・`createDiagnosis`、`web/src/api/client.ts`）
  - 文の問い（3 の `q_best_work`・5 の `q_next_month`）は飛ばせるようにする。答えを送らなくても診断は通る
  - 選んだ語をイベント選びの興味（`interests`）に入れるとき、「まだ決めていない」「まだ分からない」は入れない

- ログイン（GitHub）。ボタンだけある
- ほめ言葉を保存する操作（ネタ帳は、見るだけ）
- 本物の API。つなぐときは `web/src/api/client.ts` と `web/src/api/endpoints.ts` を直す
