import type { Diagnosis, Event, Notebook } from "@next-commit/shared";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { diagnoses, events, savedPraises } from "../db/schema";
import { compareEvents, dedupeEvents, type EventStore } from "./events";
import type { DiagnosisStore } from "./index";
import { findSameSavedPraise } from "./notebook";
import {
  diagnosisToRow,
  eventToRow,
  rowsToNotebook,
  rowToDiagnosis,
  rowToEvent,
  savedPraiseToRow,
} from "./rows";

// Drizzle の保存。db は呼ぶ側が作って渡す（ここでは接続も環境変数も扱わない）。
// 行 ⇔ shared の形は rows.ts がする。読んだ body は必ず shared の Schema で確かめる。

/** 1 回の insert に入れる行の数（パラメータの上限を超えないため）。 */
const UPSERT_CHUNK_SIZE = 200;

/** DiagnosisStore を Drizzle で作る。 */
export function createDrizzleDiagnosisStore<TSchema extends Record<string, unknown>>(
  db: PostgresJsDatabase<TSchema>,
): DiagnosisStore {
  const getNotebook = async (userId: string): Promise<Notebook> => {
    const rows = await db
      .select()
      .from(savedPraises)
      .where(eq(savedPraises.userId, userId))
      .orderBy(asc(savedPraises.savedAt), asc(savedPraises.id));
    return rowsToNotebook(userId, rows);
  };
  return {
    async getLatest(userId): Promise<Diagnosis | null> {
      const rows = await db
        .select()
        .from(diagnoses)
        .where(eq(diagnoses.userId, userId))
        .orderBy(desc(diagnoses.createdAt))
        .limit(1);
      const row = rows[0];
      return row ? rowToDiagnosis(row) : null;
    },
    async save(diagnosis) {
      // 送り直しで同じ診断をもう一度返すときは、入れ直さない（同じ ID の行があれば何もしない）。
      await db.insert(diagnoses).values(diagnosisToRow(diagnosis)).onConflictDoNothing();
    },
    getNotebook,
    async getById(userId, diagnosisId): Promise<Diagnosis | null> {
      const rows = await db
        .select()
        .from(diagnoses)
        .where(and(eq(diagnoses.id, diagnosisId), eq(diagnoses.userId, userId)))
        .limit(1);
      const row = rows[0];
      return row ? rowToDiagnosis(row) : null;
    },
    // 本物の DB では未確認。読んでから入れるので、同時に 2 回来ると二重に入る隙がある
    // （同じ点に一意の制約が無いため。今の使い方では 1 人の画面操作なので許す）。
    async savePraise(userId, saved) {
      const same = findSameSavedPraise(await getNotebook(userId), saved);
      if (same) return { saved: same, created: false };
      await db.insert(savedPraises).values(savedPraiseToRow(userId, saved));
      return { saved, created: true };
    },
  };
}

/** EventStore を Drizzle で作る。上書きの相手は events_source_source_event_id_unique。 */
export function createDrizzleEventStore<TSchema extends Record<string, unknown>>(
  db: PostgresJsDatabase<TSchema>,
): EventStore {
  return {
    async upsertEvents(input) {
      const unique = dedupeEvents(input);
      for (let start = 0; start < unique.length; start += UPSERT_CHUNK_SIZE) {
        const rows = unique.slice(start, start + UPSERT_CHUNK_SIZE).map(eventToRow);
        await db
          .insert(events)
          .values(rows)
          .onConflictDoUpdate({
            target: [events.source, events.sourceEventId],
            set: {
              startsAt: sql`excluded.starts_at`,
              difficulty: sql`excluded.difficulty`,
              fetchedAt: sql`excluded.fetched_at`,
              body: sql`excluded.body`,
            },
          });
      }
      return unique.length;
    },
    async listEvents(): Promise<Event[]> {
      const rows = await db.select().from(events);
      return rows.map(rowToEvent).sort(compareEvents);
    },
  };
}
