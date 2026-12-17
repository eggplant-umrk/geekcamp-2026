import { type DbHandle, openDb } from "./db/client";
import {
  createProductionApp,
  type ProductionApp,
  type ProductionEnv,
  runScheduledIngest,
} from "./production";
import { runLoggedScheduled } from "./request-log";

// Workers の本番の入り口（wrangler.jsonc の main）。
// 見本の JSON・見本の取得・見本のメモリの保存は、ここからは読み込まない。
// 起動のとき（isolate を作るとき）に評価する量を減らすため、index.ts（手元・テスト・web/ の型用）とは分けてある。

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
    await runLoggedScheduled("events_ingest", () => runScheduledIngest(env));
  },
};
