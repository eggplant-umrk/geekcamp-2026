import {
  type Diagnosis,
  DiagnosisSchema,
  type Event,
  EventSchema,
  type Notebook,
  NotebookSchema,
  type SavedPraise,
  SavedPraiseSchema,
} from "@next-commit/shared";
import type { diagnoses, events, savedPraises } from "../db/schema";

// DB の行 ⇔ shared の形をつなぐ純粋な関数。DB にはつながない。
// 行から戻すときは、body（jsonb）を必ず shared の Schema で確かめる。
// body が正。ほかの列は、検索用に body から写したもの。

export type DiagnosisInsertRow = typeof diagnoses.$inferInsert;
export type SavedPraiseInsertRow = typeof savedPraises.$inferInsert;
export type EventInsertRow = typeof events.$inferInsert;

/** 行から戻すときに要る列（body だけ）。 */
export interface BodyRow {
  body: unknown;
}

/** 診断 → diagnoses の行。 */
export function diagnosisToRow(diagnosis: Diagnosis): DiagnosisInsertRow {
  return {
    id: diagnosis.id,
    userId: diagnosis.userId,
    createdAt: new Date(diagnosis.createdAt),
    level: diagnosis.level.level,
    ruleVersion: diagnosis.level.ruleVersion,
    body: diagnosis,
  };
}

/** diagnoses の行 → 診断。壊れた body は例外で弾く。 */
export function rowToDiagnosis(row: BodyRow): Diagnosis {
  return DiagnosisSchema.parse(row.body);
}

/** 保存したほめ言葉 → saved_praises の行。userId は持ち主。 */
export function savedPraiseToRow(userId: string, saved: SavedPraise): SavedPraiseInsertRow {
  return {
    id: saved.id,
    userId,
    diagnosisId: saved.diagnosisId,
    savedAt: new Date(saved.savedAt),
    body: saved,
  };
}

/** saved_praises の行 → 保存したほめ言葉。壊れた body は例外で弾く。 */
export function rowToSavedPraise(row: BodyRow): SavedPraise {
  return SavedPraiseSchema.parse(row.body);
}

/**
 * saved_praises の行の一覧 → ネタ帳。並びは渡された順のまま。
 * 行が無ければ、空のネタ帳（createMemoryStore と同じ形）。
 */
export function rowsToNotebook(userId: string, rows: BodyRow[]): Notebook {
  return NotebookSchema.parse({
    schemaVersion: 1,
    userId,
    savedPraises: rows.map(rowToSavedPraise),
  });
}

/** イベント → events の行。 */
export function eventToRow(event: Event): EventInsertRow {
  return {
    id: event.id,
    source: event.source,
    sourceEventId: event.sourceEventId,
    startsAt: new Date(event.startsAt),
    difficulty: event.difficulty,
    fetchedAt: new Date(event.fetchedAt),
    body: event,
  };
}

/** events の行 → イベント。壊れた body は例外で弾く。 */
export function rowToEvent(row: BodyRow): Event {
  return EventSchema.parse(row.body);
}
