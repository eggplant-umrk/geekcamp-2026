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

/** GitHub の login の最大の長さ。 */
export const GITHUB_LOGIN_MAX_LENGTH = 39;
/** 興味の 1 語の最大の長さ。 */
export const INTEREST_MAX_LENGTH = 50;

/** GitHub の login の形。英数字とハイフン、最大 39 文字、先頭はハイフン以外。 */
export const GithubLoginSchema = z
  .string()
  .max(GITHUB_LOGIN_MAX_LENGTH)
  .regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/);

/** POST /api/diagnoses の入力（仮の形）。 */
export const CreateDiagnosisRequestSchema = z.strictObject({
  githubLogin: GithubLoginSchema,
  /** 興味のあること。0〜5 個。1 語は 50 文字まで。 */
  interests: z.array(z.string().min(1).max(INTEREST_MAX_LENGTH)).max(5),
  /** AI の短い質問への答え。省略できる（省略しても今までどおり診断できる）。 */
  answers: z.array(AnswerSchema).max(ANSWERS_MAX_COUNT).optional(),
});
export type CreateDiagnosisRequest = z.infer<typeof CreateDiagnosisRequestSchema>;
