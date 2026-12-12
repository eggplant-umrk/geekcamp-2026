import { DiagnosisSchema, NotebookSchema } from "@next-commit/shared";
import notebookExample from "../../shared/examples/notebook.json";
import activityExample from "../../shared/examples/some-activity.json";
import { createApp } from "./app";
import { createDebugAuth, createFixedUserAuth } from "./auth";
import { createFixturePraiseWriter } from "./diagnosis/fixture-praise";
import { createDiagnosisRunner } from "./diagnosis/runner";
import { createFixtureActivitySource, createFixtureEventSource } from "./diagnosis/sources";
import {
  createFixtureConnpassFetcher,
  createMemoryIngestRunLog,
  DEFAULT_KEYWORDS,
  runConnpassIngest,
} from "./ingest/connpass";
import { createMemoryStore } from "./store";
import { createMemoryEventStore } from "./store/events";

// Hono API の入り口。見本を入れたメモリの保存で動かす（DB はまだ無い）。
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
  return createApp({ store, runner, auth });
}

// 本番の入り口。X-Debug-User-Id は受け付けない。
const app = buildApp({ allowDebugUser: false });

/** web/ から hono/client で型つきで呼ぶための型。 */
export type AppType = typeof app;

export { app };

/** Cron Triggers の呼び出し。Workers の型が入っていないので、使う分だけ最小の型を書く。 */
interface ScheduledControllerLike {
  scheduledTime: number;
  cron: string;
}

// 毎日の取り込み。今は見本の取得とメモリの保存だけ（本物の connpass には問い合わせない）。
const ingestEventStore = createMemoryEventStore();
const ingestRunLog = createMemoryIngestRunLog();

// setTimeout の型は入っていないので、globalThis から最小の型で取り出す。
const timer = globalThis as unknown as {
  setTimeout: (callback: () => void, ms: number) => unknown;
};

async function scheduled(_controller?: ScheduledControllerLike): Promise<void> {
  await runConnpassIngest({
    fetcher: createFixtureConnpassFetcher(),
    store: ingestEventStore,
    now: () => new Date(),
    sleep: (ms) => new Promise<void>((resolve) => timer.setTimeout(resolve, ms)),
    runLog: ingestRunLog,
    keywords: DEFAULT_KEYWORDS,
  });
}

// Workers の形。fetch は API、scheduled は Cron Triggers から呼ばれる。
export default { fetch: app.fetch, scheduled };
