import { z } from "zod";
import { EventIdSchema } from "./event";
import { EvidenceIdSchema } from "./evidence";

// AI の出力：AI は「選んで書く」だけ。数えたり、レベルを決めたりしない。
// ここに出てくる根拠 ID とイベント ID が実在するかは、DiagnosisSchema が確かめる。
// 文の長さと数には上限を置く（外から来た文に AI が引きずられて、長い文や多すぎる項目を返したときに弾く）。
// 2026/12/16 の本物の診断 4 件では、文は最長 136 文字・ほめる点は最多 5 個だった。

/** ほめる点。必ず根拠 ID を1つ以上持つ。 */
export const PraiseSchema = z.strictObject({
  text: z.string().min(1).max(300),
  evidenceIds: z.array(EvidenceIdSchema).min(1),
});
export type Praise = z.infer<typeof PraiseSchema>;

/** 足りないところ。 */
export const GapSchema = z.strictObject({
  text: z.string().min(1).max(300),
});

/** 次にやること。 */
export const NextActionSchema = z.strictObject({
  title: z.string().min(1).max(60),
  detail: z.string().min(1).max(300),
});

/** おすすめイベント。イベント ID と理由。 */
export const RecommendedEventSchema = z.strictObject({
  eventId: EventIdSchema,
  reason: z.string().min(1).max(200),
});

export const AiOutputSchema = z.strictObject({
  /** 使ったモデルの名前。 */
  model: z.string().min(1),
  /** ほめる点。1〜5 個。 */
  praises: z.array(PraiseSchema).min(1).max(5),
  /** 足りないところ。5 個まで。 */
  gaps: z.array(GapSchema).max(5),
  /** 次にやること。1〜3 個。 */
  nextActions: z.array(NextActionSchema).min(1).max(3),
  /** おすすめイベント。3 個まで。 */
  recommendedEvents: z.array(RecommendedEventSchema).max(3),
});
export type AiOutput = z.infer<typeof AiOutputSchema>;
