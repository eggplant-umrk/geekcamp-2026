import { DiagnosisSchema, NotebookSchema } from "@next-commit/shared";
import notebookExample from "../../shared/examples/notebook.json";
import activityExample from "../../shared/examples/some-activity.json";
import { createApp } from "./app";
import { createDebugAuth, createFixedUserAuth } from "./auth";
import { LOCAL_ALLOWED_ORIGINS } from "./cors";
import { type DbHandle, openDb } from "./db/client";
import { createFixturePraiseWriter } from "./diagnosis/fixture-praise";
import { createDiagnosisRunner } from "./diagnosis/runner";
import { createFixtureActivitySource, createFixtureEventSource } from "./diagnosis/sources";
import {
  createProductionApp,
  type ProductionApp,
  type ProductionEnv,
  runScheduledIngest,
} from "./production";
import { runLoggedScheduled } from "./request-log";
import { createMemoryStore } from "./store";

// Hono API の入り口。
// default export が本番（Workers）の入り口。buildApp・app は、見本を入れたメモリの保存で動く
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

export { app };

/** Workers が渡す ctx。使う分だけの最小の型（Workers の型は入れていない）。 */
interface WorkerContext {
  waitUntil(promise: Promise<unknown>): void;
}

/**
 * 返事を返したあとに、DB の接続を閉じる。ctx が無いとき（テストなど）は、待たずに閉じ始める。
 * Workers は接続をリクエストをまたいで持てないので、閉じないと、プーラーに使い終わった接続が残る。
 */
export function closeAfterResponse(handle: DbHandle, ctx?: WorkerContext): void {
  const closing = handle.close();
  if (ctx) ctx.waitUntil(closing);
}

/** Cron Triggers の呼び出し。Workers の型が入っていないので、使う分だけ最小の型を書く。 */
interface ScheduledControllerLike {
  scheduledTime: number;
  cron: string;
}

// 本番の形。fetch は API、scheduled は Cron Triggers（1 日 1 回）から呼ばれる。
// 部品は env から本物を組み立てる（production.ts）。見本の app・取得・保存には戻らない。
// DB の接続は Workers で持ち越せないので、リクエストごと・実行ごとに作る。
export default {
  async fetch(
    request: Parameters<ProductionApp["fetch"]>[0],
    env: ProductionEnv,
    ctx?: WorkerContext,
  ) {
    // DATABASE_URL が無いときは開かない（createProductionApp が 503 misconfigured を返す）。
    const handle = env.DATABASE_URL ? openDb(env) : null;
    try {
      return await createProductionApp(env, handle ? { db: handle.db } : {}).fetch(request);
    } finally {
      if (handle) closeAfterResponse(handle, ctx);
    }
  },
  async scheduled(
    _controller: ScheduledControllerLike,
    env: ProductionEnv,
    _ctx?: WorkerContext,
  ): Promise<void> {
    // 取り込みの中で開いた DB の接続は、runScheduledIngest が終わるときに閉じる。
    // 1 回ごとに 1 行のログ（種類・かかった時間・結果の数）。
    await runLoggedScheduled("connpass_ingest", () => runScheduledIngest(env));
  },
};

export type { ProductionEnv } from "./production";
export { createProductionApp, runScheduledIngest } from "./production";
