import { z } from "zod";

// API のエラーの形。どの道のどのエラーも、この形と決まった文で返す。
// message は画面にそのまま出せる日本語の文。内部の理由（Zod の文・環境変数の名前など）は入れない。

/** エラーの code の一覧。API が返しうる code は、ここにあるものだけ。 */
export const ERROR_CODES = [
  "invalid_request",
  "invalid_answers",
  "unauthorized",
  "forbidden_login",
  "not_found",
  "payload_too_large",
  "no_evidence",
  "rate_limited",
  "rate_limited_hourly",
  "diagnosis_in_progress",
  "github_unavailable",
  "ai_failed",
  "ai_invalid",
  "internal_error",
  "not_implemented",
  "misconfigured",
] as const;

export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

/** code ごとの決まった日本語の文。API はこの文を返す。 */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  invalid_request: "入力が正しくありません。内容を見直してください。",
  invalid_answers: "質問への答えが正しくありません。選び直してください。",
  unauthorized: "ログインしてください。",
  forbidden_login: "自分の GitHub アカウントだけ診断できます。",
  not_found: "見つかりませんでした。",
  payload_too_large: "入力が大きすぎます。",
  no_evidence: "活動の根拠も質問の答えも無いので、診断を作れません。",
  rate_limited: "今日の診断はここまでです。明日また試してください。",
  rate_limited_hourly: "短い時間に何度も診断しました。少し時間をおいてから試してください。",
  diagnosis_in_progress:
    "前に送った診断が、作っている途中で止まったか、まだ作っています。少し待ってから、もう一度「診断する」を押してください。",
  github_unavailable: "GitHub から活動を取れませんでした。少し待ってから試してください。",
  ai_failed: "AI の呼び出しに失敗しました。少し待ってから試してください。",
  ai_invalid: "AI の答えを診断にできませんでした。少し待ってから試してください。",
  internal_error: "サーバーでエラーが起きました。少し待ってから試してください。",
  not_implemented: "この機能はまだ使えません。",
  misconfigured: "サーバーの設定が足りません。管理する人に知らせてください。",
};

/** code ごとの HTTP の状態。 */
export const ERROR_STATUS = {
  invalid_request: 400,
  invalid_answers: 400,
  unauthorized: 401,
  forbidden_login: 403,
  not_found: 404,
  payload_too_large: 413,
  no_evidence: 422,
  rate_limited: 429,
  rate_limited_hourly: 429,
  diagnosis_in_progress: 409,
  github_unavailable: 502,
  ai_failed: 502,
  ai_invalid: 502,
  internal_error: 500,
  not_implemented: 503,
  misconfigured: 503,
} as const satisfies Record<ErrorCode, number>;

/** エラーの返事。どの道でも同じ形で返す。 */
export const ErrorResponseSchema = z.strictObject({
  error: z.strictObject({
    /** 機械が読む短い名前（例：not_found）。 */
    code: ErrorCodeSchema,
    /** 画面にそのまま出せる日本語の文。 */
    message: z.string().min(1),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

/** code から、決まった文のエラーの返事を作る。 */
export const errorResponse = (code: ErrorCode): ErrorResponse => ({
  error: { code, message: ERROR_MESSAGES[code] },
});
