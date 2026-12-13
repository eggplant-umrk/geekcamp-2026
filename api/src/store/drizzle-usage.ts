import { and, eq, lt, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DAILY_CALL_LIMIT, type UsageLimiter } from "../ai/praise";
import { aiUsage, diagnosisRequests, ingestRuns } from "../db/schema";
import {
  type DiagnosisRequestLimiter,
  HOURLY_DIAGNOSIS_LIMIT,
  jstHour,
} from "../diagnosis/hourly-limit";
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
    async hasRemaining(userId) {
      if (!canConsumeAtAll(limit)) return false;
      const rows = await db
        .select({ count: aiUsage.count })
        .from(aiUsage)
        .where(and(eq(aiUsage.userId, userId), eq(aiUsage.day, jstDay(now()))))
        .limit(1);
      return (rows[0]?.count ?? 0) < limit;
    },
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
 * 1 人 1 時間あたりの診断の要求の回数を diagnosis_requests で数える。枠は日本時間の 1 時間。
 * ai_usage と同じく、1 本の insert ... on conflict do update で 1 足す（count < 上限のときだけ）。
 * 行が返らなければ上限なので false。1 本の文なので、同時に来ても上限を超えない。
 */
export function createDrizzleDiagnosisRequestLimiter<TSchema extends Record<string, unknown>>(
  db: PostgresJsDatabase<TSchema>,
  options: { now?: () => Date; limitPerHour?: number } = {},
): DiagnosisRequestLimiter {
  const now = options.now ?? (() => new Date());
  const limit = options.limitPerHour ?? HOURLY_DIAGNOSIS_LIMIT;
  return {
    async tryConsume(userId) {
      if (!canConsumeAtAll(limit)) return false;
      const rows = await db
        .insert(diagnosisRequests)
        .values({ userId, hourJst: jstHour(now()), count: 1 })
        .onConflictDoUpdate({
          target: [diagnosisRequests.userId, diagnosisRequests.hourJst],
          set: { count: sql`${diagnosisRequests.count} + 1` },
          setWhere: lt(diagnosisRequests.count, limit),
        })
        .returning({ count: diagnosisRequests.count });
      return rows.length > 0;
    },
  };
}

/**
 * 前回の実行日を DB（ingest_runs）に置く。source（例：connpass）ごとに 1 行。
 * 保存が 0 件の日も記録が残り、記事の取り込みなど別の source とは混ざらない。
 */
export function createDrizzleIngestRunLog<TSchema extends Record<string, unknown>>(
  db: PostgresJsDatabase<TSchema>,
  source: string,
): IngestRunLog {
  return {
    async getLastRunDay() {
      const rows = await db
        .select({ day: ingestRuns.lastRunDay })
        .from(ingestRuns)
        .where(eq(ingestRuns.source, source))
        .limit(1);
      return rows[0]?.day ?? null;
    },
    async setLastRunDay(day) {
      await db
        .insert(ingestRuns)
        .values({ source, lastRunDay: day })
        .onConflictDoUpdate({ target: ingestRuns.source, set: { lastRunDay: day } });
    },
  };
}
