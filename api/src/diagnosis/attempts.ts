import { type AiOutput, AiOutputSchema } from "@next-commit/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { diagnosisAttempts } from "../db/schema";

// 診断の要求 1 回ぶんの記録。画面は「診断する」を押すたびに requestId を 1 つ作り、
// 落ちて自動で送り直すときも同じ requestId を付ける（web/src/api/client.ts）。
// api は requestId ごとに 1 行持ち、送り直しで次のことが起きないようにする。
// - 同じ診断を 2 回数える（1 時間の上限・1 日の上限）
// - AI を 2 回呼ぶ
// 数えるのは DB なので、Cloudflare の口と予備の口（Supabase）の両方で同じ行を見る。

/** 要求を受けた口。どちらで答えたかを DB とログに残す。 */
export type ServedBy = "cloudflare" | "supabase" | "local";

/** requestId の形（画面は UUID を付ける）。英数字と - と _ だけ、8〜64 文字。 */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/** その requestId の、今の状態。 */
export type AttemptState =
  /** 初めての要求か、前の要求が 1 時間の上限で数える前に止まった。いつもどおり数えて進む。 */
  | { kind: "new" }
  /** 前の要求で診断まで作れた。その診断を返す（数えない・AI を呼ばない）。 */
  | { kind: "done"; diagnosisId: string }
  /** 前の要求で AI の出力まで取れた（診断の保存の前に落ちた）。AI を呼ばずに、その出力を使う。 */
  | { kind: "ai_done"; output: AiOutput }
  /** 前の要求は 1 時間の上限で数え済みで、AI はまだ呼んでいない。数えずに進む。 */
  | { kind: "counted" };

export interface DiagnosisAttemptStore {
  /** 行が無ければ作って new。あれば、今の状態を返す。 */
  begin(userId: string, requestId: string, servedBy: ServedBy): Promise<AttemptState>;
  /** 1 時間の上限で数えたことを残す（数えて通ったあとに呼ぶ）。 */
  markCounted(userId: string, requestId: string): Promise<void>;
  /**
   * AI を呼ぶ前に、目印を付ける。ほかの要求が先に付けていたら false（AI を呼ばない）。
   * 1 本の update（ai_started_at が空のときだけ）なので、同時に来ても 1 つだけが true になる。
   */
  claimAi(userId: string, requestId: string): Promise<boolean>;
  /** AI の出力を残す（診断の保存の前に落ちても、送り直しで使えるように）。 */
  saveAiOutput(userId: string, requestId: string, output: AiOutput): Promise<void>;
  /** 作れた診断の ID と、答えた口を残す。 */
  finish(userId: string, requestId: string, diagnosisId: string, servedBy: ServedBy): Promise<void>;
}

interface AttemptRow {
  hourlyCounted: boolean;
  aiStartedAt: Date | null;
  aiOutput: unknown;
  diagnosisId: string | null;
}

/**
 * 行から状態を決める（純粋）。AI の出力が形に合わないときは、無いのと同じに扱わず、
 * AI を呼び始めた後と同じ（呼ばない）にする。ai_started_at があって出力が無いときは、
 * ほかの要求が AI を呼んでいる途中なので null（呼ぶ側が 409 にする）。
 */
export function attemptStateFromRow(row: AttemptRow): AttemptState | null {
  if (row.diagnosisId) return { kind: "done", diagnosisId: row.diagnosisId };
  if (row.aiOutput != null) {
    const parsed = AiOutputSchema.safeParse(row.aiOutput);
    return parsed.success ? { kind: "ai_done", output: parsed.data } : null;
  }
  if (row.aiStartedAt) return null;
  // 数える前に落ちた・1 時間の上限の 429 で止まった要求は、送り直しでもう一度数える
  // （同じ requestId を使い回して、1 時間の上限を飛ばせないように）。
  return row.hourlyCounted ? { kind: "counted" } : { kind: "new" };
}

/** メモリで持つ記録（手元・テスト用）。再起動すると消える。 */
export function createMemoryAttemptStore(): DiagnosisAttemptStore & {
  rows: Map<string, AttemptRow & { servedBy: ServedBy }>;
} {
  const rows = new Map<string, AttemptRow & { servedBy: ServedBy }>();
  const key = (userId: string, requestId: string) => `${userId}:${requestId}`;
  return {
    rows,
    async begin(userId, requestId, servedBy) {
      const found = rows.get(key(userId, requestId));
      if (!found) {
        rows.set(key(userId, requestId), {
          hourlyCounted: false,
          aiStartedAt: null,
          aiOutput: null,
          diagnosisId: null,
          servedBy,
        });
        return { kind: "new" };
      }
      found.servedBy = servedBy;
      return attemptStateFromRow(found) ?? inProgress();
    },
    async markCounted(userId, requestId) {
      const found = rows.get(key(userId, requestId));
      if (found) found.hourlyCounted = true;
    },
    async claimAi(userId, requestId) {
      const found = rows.get(key(userId, requestId));
      if (!found || found.aiStartedAt) return false;
      found.aiStartedAt = new Date();
      return true;
    },
    async saveAiOutput(userId, requestId, output) {
      const found = rows.get(key(userId, requestId));
      if (found) found.aiOutput = output;
    },
    async finish(userId, requestId, diagnosisId, servedBy) {
      const found = rows.get(key(userId, requestId));
      if (found) {
        found.diagnosisId = diagnosisId;
        found.servedBy = servedBy;
      }
    },
  };
}

/** ほかの要求が AI を呼んでいる途中（begin が投げる。runner が 409 にする）。 */
export class AttemptInProgressError extends Error {
  constructor() {
    super("attempt_in_progress");
    this.name = "AttemptInProgressError";
  }
}

function inProgress(): never {
  throw new AttemptInProgressError();
}

/** DB に置く記録（diagnosis_attempts 表）。 */
export function createDrizzleAttemptStore<TSchema extends Record<string, unknown>>(
  db: PostgresJsDatabase<TSchema>,
): DiagnosisAttemptStore {
  const where = (userId: string, requestId: string) =>
    and(eq(diagnosisAttempts.userId, userId), eq(diagnosisAttempts.requestId, requestId));
  return {
    async begin(userId, requestId, servedBy) {
      const inserted = await db
        .insert(diagnosisAttempts)
        .values({ userId, requestId, servedBy })
        .onConflictDoNothing()
        .returning({ requestId: diagnosisAttempts.requestId });
      if (inserted.length > 0) return { kind: "new" };
      const rows = await db
        .update(diagnosisAttempts)
        .set({ servedBy })
        .where(where(userId, requestId))
        .returning({
          hourlyCounted: diagnosisAttempts.hourlyCounted,
          aiStartedAt: diagnosisAttempts.aiStartedAt,
          aiOutput: diagnosisAttempts.aiOutput,
          diagnosisId: diagnosisAttempts.diagnosisId,
        });
      const row = rows[0];
      if (!row) return { kind: "new" };
      return attemptStateFromRow(row) ?? inProgress();
    },
    async markCounted(userId, requestId) {
      await db
        .update(diagnosisAttempts)
        .set({ hourlyCounted: true })
        .where(where(userId, requestId));
    },
    async claimAi(userId, requestId) {
      const rows = await db
        .update(diagnosisAttempts)
        .set({ aiStartedAt: new Date() })
        .where(and(where(userId, requestId), isNull(diagnosisAttempts.aiStartedAt)))
        .returning({ requestId: diagnosisAttempts.requestId });
      return rows.length > 0;
    },
    async saveAiOutput(userId, requestId, output) {
      await db.update(diagnosisAttempts).set({ aiOutput: output }).where(where(userId, requestId));
    },
    async finish(userId, requestId, diagnosisId, servedBy) {
      await db
        .update(diagnosisAttempts)
        .set({ diagnosisId, servedBy })
        .where(where(userId, requestId));
    },
  };
}
