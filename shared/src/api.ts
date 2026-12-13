import { z } from "zod";
import { ANSWERS_MAX_COUNT, AnswerSchema } from "./question";

// API の入出力のうち、診断・ネタ帳の形に入らないもの。
// 診断と話せるネタ帳の形は diagnosis.ts・notebook.ts を使う。

/** GET /api/health の返事。 */
export const HealthResponseSchema = z.strictObject({
  status: z.literal("ok"),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/** エラーの返事。どの道でも同じ形で返す。 */
export const ErrorResponseSchema = z.strictObject({
  error: z.strictObject({
    /** 機械が読む短い名前（例：not_found）。 */
    code: z.string().min(1),
    /** 人が読む説明。 */
    message: z.string().min(1),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

/** POST /api/diagnoses の入力（仮の形）。 */
export const CreateDiagnosisRequestSchema = z.strictObject({
  githubLogin: z.string().min(1),
  /** 興味のあること。0〜5 個。 */
  interests: z.array(z.string().min(1)).max(5),
  /** AI の短い質問への答え。省略できる（省略しても今までどおり診断できる）。 */
  answers: z.array(AnswerSchema).max(ANSWERS_MAX_COUNT).optional(),
});
export type CreateDiagnosisRequest = z.infer<typeof CreateDiagnosisRequestSchema>;
