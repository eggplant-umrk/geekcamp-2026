import type { Diagnosis, Event, Notebook } from "@next-commit/shared";
import { asc, desc, eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { diagnoses, events, savedPraises } from "../db/schema";
import { compareEvents, dedupeEvents, type EventStore } from "./events";
import type { DiagnosisStore } from "./index";
import { diagnosisToRow, eventToRow, rowsToNotebook, rowToDiagnosis, rowToEvent } from "./rows";

// Drizzle の保存。db は呼ぶ側が作って渡す（ここでは接続も環境変数も扱わない）。
// 行 ⇔ shared の形は rows.ts がする。読んだ body は必ず shared の Schema で確かめる。

/** 1 回の insert に入れる行の数（パラメータの上限を超えないため）。 */
const UPSERT_CHUNK_SIZE = 200;

/** DiagnosisStore を Drizzle で作る。 */
export function createDrizzleDiagnosisStore<TSchema extends Record<string, unknown>>(
  db: PostgresJsDatabase<TSchema>,
): DiagnosisStore {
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
      await db.insert(diagnoses).values(diagnosisToRow(diagnosis));
    },
    async getNotebook(userId): Promise<Notebook> {
      const rows = await db
        .select()
        .from(savedPraises)
        .where(eq(savedPraises.userId, userId))
        .orderBy(asc(savedPraises.savedAt), asc(savedPraises.id));
      return rowsToNotebook(userId, rows);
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
