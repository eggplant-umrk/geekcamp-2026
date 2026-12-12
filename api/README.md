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
