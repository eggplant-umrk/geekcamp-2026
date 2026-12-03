import { z } from "zod";
import { AiOutputSchema } from "./ai";
import { EventSchema } from "./event";
import { DateTimeSchema, EvidenceSchema } from "./evidence";
import { DiagnosisDiffSchema, LevelResultSchema } from "./level";

// 診断1回ぶんの結果。API が返し、画面が受け取る形。

function findDuplicates(ids: string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  return [...duplicates];
}

export const DiagnosisSchema = z
  .strictObject({
    /** この形の版。形を変えたら上げる。 */
    schemaVersion: z.literal(1),
    id: z.string().min(1),
    /** 利用者の ID（Supabase Auth の ID を使う想定）。 */
    userId: z.uuid(),
    createdAt: DateTimeSchema,
    /** コードが作った根拠の一覧。 */
    evidences: z.array(EvidenceSchema),
    /** コードが決めたレベル。 */
    level: LevelResultSchema,
    /** 前回との差分。初めての診断では null。 */
    diff: DiagnosisDiffSchema.nullable(),
    /** コードが絞り込んだイベントの候補。AI はこの中から選ぶ。 */
    eventCandidates: z.array(EventSchema),
    /** AI の出力。 */
    ai: AiOutputSchema,
  })
  .superRefine((diagnosis, ctx) => {
    const evidenceIds = diagnosis.evidences.map((evidence) => evidence.id);
    const eventIds = diagnosis.eventCandidates.map((event) => event.id);
    const evidenceIdSet = new Set(evidenceIds);
    const eventIdSet = new Set(eventIds);

    for (const id of findDuplicates(evidenceIds)) {
      ctx.addIssue({
        code: "custom",
        path: ["evidences"],
        message: `根拠 ID が重なっている: ${id}`,
      });
    }
    for (const id of findDuplicates(eventIds)) {
      ctx.addIssue({
        code: "custom",
        path: ["eventCandidates"],
        message: `イベント ID が重なっている: ${id}`,
      });
    }

    // AI が引用した根拠 ID は、根拠の一覧に実在しないといけない。
    diagnosis.ai.praises.forEach((praise, praiseIndex) => {
      praise.evidenceIds.forEach((id, idIndex) => {
        if (!evidenceIdSet.has(id)) {
          ctx.addIssue({
            code: "custom",
            path: ["ai", "praises", praiseIndex, "evidenceIds", idIndex],
            message: `実在しない根拠 ID: ${id}`,
          });
        }
      });
    });

    // AI がすすめたイベント ID は、候補の中に実在しないといけない。
    diagnosis.ai.recommendedEvents.forEach((recommended, index) => {
      if (!eventIdSet.has(recommended.eventId)) {
        ctx.addIssue({
          code: "custom",
          path: ["ai", "recommendedEvents", index, "eventId"],
          message: `実在しないイベント ID: ${recommended.eventId}`,
        });
      }
    });

    // 差分の「新しい根拠」も、根拠の一覧に実在しないといけない。
    diagnosis.diff?.newEvidenceIds.forEach((id, index) => {
      if (!evidenceIdSet.has(id)) {
        ctx.addIssue({
          code: "custom",
          path: ["diff", "newEvidenceIds", index],
          message: `実在しない根拠 ID: ${id}`,
        });
      }
    });

    // 差分のレベルの増減は、今回と前回のレベルの差と合っていないといけない。
    if (
      diagnosis.diff &&
      diagnosis.level.level - diagnosis.diff.previousLevel !== diagnosis.diff.levelChange
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["diff", "levelChange"],
        message: "レベルの増減が、今回と前回のレベルの差と合っていない",
      });
    }
  });
export type Diagnosis = z.infer<typeof DiagnosisSchema>;
