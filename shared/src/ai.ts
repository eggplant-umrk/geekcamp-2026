import { z } from "zod";
import { EventIdSchema } from "./event";
import { EvidenceIdSchema } from "./evidence";

// AI の出力：AI は「選んで書く」だけ。数えたり、レベルを決めたりしない。
// ここに出てくる根拠 ID とイベント ID が実在するかは、DiagnosisSchema が確かめる。

/** ほめる点。必ず根拠 ID を1つ以上持つ。 */
export const PraiseSchema = z.strictObject({
  text: z.string().min(1),
  evidenceIds: z.array(EvidenceIdSchema).min(1),
});
export type Praise = z.infer<typeof PraiseSchema>;

/** 足りないところ。 */
export const GapSchema = z.strictObject({
  text: z.string().min(1),
});

/** 次にやること。 */
export const NextActionSchema = z.strictObject({
  title: z.string().min(1),
  detail: z.string().min(1),
});

/** おすすめイベント。イベント ID と理由。 */
export const RecommendedEventSchema = z.strictObject({
  eventId: EventIdSchema,
  reason: z.string().min(1),
});

export const AiOutputSchema = z.strictObject({
  /** 使ったモデルの名前。 */
  model: z.string().min(1),
  /** ほめる点。0 個でもよい（無理に作らせない）。 */
  praises: z.array(PraiseSchema),
  gaps: z.array(GapSchema),
  /** 次にやること。1〜3 個。 */
  nextActions: z.array(NextActionSchema).min(1).max(3),
  recommendedEvents: z.array(RecommendedEventSchema),
});
export type AiOutput = z.infer<typeof AiOutputSchema>;
