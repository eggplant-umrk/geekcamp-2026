import type { AiOutput, Diagnosis, Event, SavedPraise } from "@next-commit/shared";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

// DB の表（Supabase の Postgres を想定）。
// 正とするデータの形は shared/ の Zod。body（jsonb）に入れた中身は、
// 読むときに必ず shared の Schema（DiagnosisSchema など）で確かめる。$type は型の目印だけで、実行時には確かめない。
// 利用者の表は作らない。user_id は Supabase Auth の auth.users の ID を使う想定。
// 別のスキーマの表なので、外部キーは張らない。

/** 診断 1 回ぶん。DiagnosisStore の getLatest / save に使う。 */
export const diagnoses = pgTable(
  "diagnoses",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    // 検索用に body から写した列。正は body。
    level: integer("level").notNull(),
    ruleVersion: text("rule_version").notNull(),
    /** Diagnosis 全体。読むときに shared の DiagnosisSchema で確かめる。 */
    body: jsonb("body").$type<Diagnosis>().notNull(),
  },
  (table) => [
    index("diagnoses_user_id_idx").on(table.userId),
    index("diagnoses_created_at_idx").on(table.createdAt),
  ],
);

/** ネタ帳の 1 件（shared の SavedPraise）。DiagnosisStore の getNotebook に使う。 */
export const savedPraises = pgTable(
  "saved_praises",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    diagnosisId: text("diagnosis_id")
      .notNull()
      .references(() => diagnoses.id),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull(),
    /** SavedPraise 全体。読むときに shared の SavedPraiseSchema で確かめる。 */
    body: jsonb("body").$type<SavedPraise>().notNull(),
  },
  (table) => [
    index("saved_praises_user_id_idx").on(table.userId),
    index("saved_praises_diagnosis_id_idx").on(table.diagnosisId),
  ],
);

/** 保存したイベント（shared の Event）。1 日 1 回のバッチで入れる。 */
export const events = pgTable(
  "events",
  {
    id: text("id").primaryKey(),
    source: text("source").notNull(),
    sourceEventId: text("source_event_id").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    difficulty: text("difficulty").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
    /** Event 全体。読むときに shared の EventSchema で確かめる。 */
    body: jsonb("body").$type<Event>().notNull(),
  },
  (table) => [
    // 同じ取得元の同じイベントを二重に入れない（バッチの upsert の相手）。
    unique("events_source_source_event_id_unique").on(table.source, table.sourceEventId),
    index("events_starts_at_idx").on(table.startsAt),
  ],
);

/** 1 人 1 日の AI の回数。UsageLimiter を DB に置くときに使う。 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    userId: uuid("user_id").notNull(),
    /** 日本時間の日付（例：2026-12-12）。 */
    day: date("day", { mode: "string" }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day] })],
);

/**
 * 1 人 1 時間あたりの診断の要求の回数（Claude を呼ぶ前に終わる要求も数える）。
 * 上限の値は docs/numbers.md と同じ（api/src/diagnosis/hourly-limit.ts）。古い行は消していない。
 */
export const diagnosisRequests = pgTable(
  "diagnosis_requests",
  {
    userId: uuid("user_id").notNull(),
    /** 日本時間の 1 時間の枠（例：2026-12-13T09）。 */
    hourJst: text("hour_jst").notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.userId, table.hourJst] })],
);

/**
 * 取り込みの「前回の実行日」。source ごとに 1 行（例：connpass・zenn・qiita）。
 * 保存が 0 件の日も記録が残り、取り込み同士で混ざらない。
 */
export const ingestRuns = pgTable("ingest_runs", {
  source: text("source").primaryKey(),
  /** 日本時間の日付（例：2026-12-13）。 */
  lastRunDay: date("last_run_day", { mode: "string" }).notNull(),
});

/**
 * 診断の要求 1 回ぶんの記録。画面が付けた requestId（送り直しても同じ）ごとに 1 行。
 * 送り直しで、同じ診断を 2 回数えない・AI を 2 回呼ばないために使う（api/src/diagnosis/attempts.ts）。
 * served_by は、最後にこの要求を受けた口（cloudflare・supabase）。
 */
export const diagnosisAttempts = pgTable(
  "diagnosis_attempts",
  {
    userId: uuid("user_id").notNull(),
    requestId: text("request_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    servedBy: text("served_by").notNull(),
    /** 1 時間の上限で数え済みか。数える前に落ちた・429 で止まった要求は、送り直しでもう一度数える。 */
    hourlyCounted: boolean("hourly_counted").notNull().default(false),
    /** AI を呼び始めた時刻。2 つ目の要求が AI を呼ばないための目印。 */
    aiStartedAt: timestamp("ai_started_at", { withTimezone: true }),
    /** AI の出力（shared の AiOutput）。読むときに AiOutputSchema で確かめる。 */
    aiOutput: jsonb("ai_output").$type<AiOutput>(),
    /** 作れた診断の ID。 */
    diagnosisId: text("diagnosis_id"),
  },
  (table) => [primaryKey({ columns: [table.userId, table.requestId] })],
);
