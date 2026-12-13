import { desc, lt, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DAILY_CALL_LIMIT, type UsageLimiter } from "../ai/praise";
import { aiUsage, events } from "../db/schema";
import { type IngestRunLog, jstDay } from "../ingest/connpass";

// DB に置く UsageLimiter と IngestRunLog。db は呼ぶ側が作って渡す。
// 本物の DB での動きは未確認（テストは純粋な所だけ）。

/** 上限の判定（純粋）。上限が 0 以下なら、DB を見ずに使えない。 */
export function canConsumeAtAll(limitPerDay: number): boolean {
  return limitPerDay > 0;
}

/**
 * 1 人 1 日の回数を ai_usage で数える。日付は日本時間。
 * insert ... on conflict do update で 1 足す。更新は count < 上限のときだけ。
 * 行が返らなければ上限なので、足さずに false。1 本の文なので、同時に来ても上限を超えない。
 */
export function createDrizzleUsageLimiter<TSchema extends Record<string, unknown>>(
  db: PostgresJsDatabase<TSchema>,
  options: { now?: () => Date; limitPerDay?: number } = {},
): UsageLimiter {
  const now = options.now ?? (() => new Date());
  const limit = options.limitPerDay ?? DAILY_CALL_LIMIT;
  return {
    async tryConsume(userId) {
      if (!canConsumeAtAll(limit)) return false;
      const rows = await db
        .insert(aiUsage)
        .values({ userId, day: jstDay(now()), count: 1 })
        .onConflictDoUpdate({
          target: [aiUsage.userId, aiUsage.day],
          set: { count: sql`${aiUsage.count} + 1` },
          setWhere: lt(aiUsage.count, limit),
        })
        .returning({ count: aiUsage.count });
      return rows.length > 0;
    },
  };
}

/**
 * 前回の実行日を DB に置く。表は増やさない。
 * events.fetched_at の最大値を日本時間の日付にして返す（取り込みが保存した最後の日）。
 * 保存が 0 件の日は記録が残らないので、その日はもう 1 回走ることがある（同じ行の上書きなので害は無い）。
 * setLastRunDay は何もしない（保存した行の fetched_at が記録になる）。
 */
export function createDrizzleIngestRunLog<TSchema extends Record<string, unknown>>(
  db: PostgresJsDatabase<TSchema>,
): IngestRunLog {
  return {
    async getLastRunDay() {
      const rows = await db
        .select({ fetchedAt: events.fetchedAt })
        .from(events)
        .orderBy(desc(events.fetchedAt))
        .limit(1);
      const row = rows[0];
      return row ? jstDay(row.fetchedAt) : null;
    },
    async setLastRunDay() {
      // 何もしない。理由は上のコメント。
    },
  };
}
