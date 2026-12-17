import { DiagnosisSchema, NotebookSchema } from "@next-commit/shared";
import notebookExample from "../../shared/examples/notebook.json";
import activityExample from "../../shared/examples/some-activity.json";
import { createApp } from "./app";
import { createDebugAuth, createFixedUserAuth } from "./auth";
import { LOCAL_ALLOWED_ORIGINS } from "./cors";
import { createFixturePraiseWriter } from "./diagnosis/fixture-praise";
import { createDiagnosisRunner } from "./diagnosis/runner";
import { createFixtureActivitySource, createFixtureEventSource } from "./diagnosis/sources";
import { createMemoryStore } from "./store";
import worker from "./worker";

// Hono API の入り口。
// default export が本番（Workers）の入り口（中身は worker.ts。wrangler.jsonc の main は worker.ts を直接指す）。buildApp・app は、見本を入れたメモリの保存で動く
// 手元・テスト用（local.ts と web/ の型・テストが使う）。本番の default export は使わない。
const diagnosis = DiagnosisSchema.parse(activityExample);
const notebook = NotebookSchema.parse(notebookExample);

/**
 * app を作る。allowDebugUser が true のときだけ、X-Debug-User-Id を見る（手元とテスト用）。
 * false（本番の入り口）では、ヘッダーが付いていても見本の利用者に固定する。
 * 環境変数は読まない。
 */
export function buildApp({ allowDebugUser }: { allowDebugUser: boolean }) {
  const store = createMemoryStore({ diagnoses: [diagnosis], notebooks: [notebook] });

  // 診断の流れは、今は全部見本でつなぐ（見本の取得・見本の書き手）。
  // 本物の取得は後で作る。本物の Claude の書き手（createPraiseWriter）は、キーができてからつなぐ。
  let sequence = 0;
  const runner = createDiagnosisRunner({
    activity: createFixtureActivitySource(),
    events: createFixtureEventSource({ fetchedAt: new Date().toISOString() }),
    praiseWriter: createFixturePraiseWriter(),
    store,
    now: () => new Date().toISOString(),
    // crypto.randomUUID は型が見えないので、連番で作る。
    newId: () => `diag_${Date.now()}_${++sequence}`,
  });

  const auth = allowDebugUser
    ? createDebugAuth(diagnosis.userId)
    : createFixedUserAuth(diagnosis.userId);
  // 手元の画面（vite の既定の Origin）だけ、ブラウザからの呼び出しを許す。
  return createApp({ store, runner, auth, allowedOrigins: LOCAL_ALLOWED_ORIGINS });
}

// 見本の app（見本の利用者に固定。X-Debug-User-Id は受け付けない）。
// web/ の AppType とテストのために残す。本番の default export では使わない。
const app = buildApp({ allowDebugUser: false });

/** web/ から hono/client で型つきで呼ぶための型。 */
export type AppType = typeof app;

export { closeAfterResponse } from "./worker";
export { app };
export default worker;

export type { ProductionEnv } from "./production";
export { createProductionApp, runScheduledIngest } from "./production";
