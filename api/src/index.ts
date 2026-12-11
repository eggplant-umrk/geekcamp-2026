import { DiagnosisSchema, NotebookSchema } from "@next-commit/shared";
import notebookExample from "../../shared/examples/notebook.json";
import activityExample from "../../shared/examples/some-activity.json";
import { createApp } from "./app";
import { createDebugAuth } from "./auth";
import { createFixturePraiseWriter } from "./diagnosis/fixture-praise";
import { createDiagnosisRunner } from "./diagnosis/runner";
import { createFixtureActivitySource, createFixtureEventSource } from "./diagnosis/sources";
import { createMemoryStore } from "./store";

// Hono API の入り口。見本を入れたメモリの保存で動かす（DB はまだ無い）。
const diagnosis = DiagnosisSchema.parse(activityExample);
const notebook = NotebookSchema.parse(notebookExample);
const store = createMemoryStore({ diagnoses: [diagnosis], notebooks: [notebook] });

// 診断の流れは、今は全部見本でつなぐ（見本の取得・見本の書き手）。
// 本物の取得は後で作る。本物の Claude の書き手（createPraiseWriter）は、キーができてからつなぐ。
// ここでは環境変数もキーも読まない。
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

const app = createApp({
  store,
  runner,
  auth: createDebugAuth(diagnosis.userId),
});

/** web/ から hono/client で型つきで呼ぶための型。 */
export type AppType = typeof app;

export default app;
