import { DiagnosisSchema, NotebookSchema } from "@next-commit/shared";
import notebookExample from "../../shared/examples/notebook.json";
import activityExample from "../../shared/examples/some-activity.json";
import { createApp } from "./app";
import { createDebugAuth } from "./auth";
import { createMemoryStore } from "./store";

// Hono API の入り口。見本を入れたメモリの保存で動かす（DB はまだ無い）。
// 診断を作る処理（runner）は、できたらここで渡す。今は渡さないので POST は 503。
const diagnosis = DiagnosisSchema.parse(activityExample);
const notebook = NotebookSchema.parse(notebookExample);

const app = createApp({
  store: createMemoryStore({ diagnoses: [diagnosis], notebooks: [notebook] }),
  auth: createDebugAuth(diagnosis.userId),
});

/** web/ から hono/client で型つきで呼ぶための型。 */
export type AppType = typeof app;

export default app;
