import { ERROR_STATUS } from "@next-commit/shared";

/** 診断を作る途中で起きる、返す形の決まったエラーの code。 */
export type DiagnosisErrorCode =
  | "no_evidence"
  | "rate_limited"
  | "rate_limited_hourly"
  | "diagnosis_in_progress"
  | "github_unavailable"
  | "ai_failed"
  | "ai_invalid";

/**
 * 診断を作る途中で起きた、返す形の決まったエラー。
 * app.ts の onError が、code の状態と shared/ の決まった文で返す（ここに理由の文は持たない）。
 */
export class DiagnosisError extends Error {
  /**
   * @param reason ログに残す「理由の種類」（failure-log.ts の決まった文字列だけ。エラーの文は入れない）
   */
  constructor(
    readonly code: DiagnosisErrorCode,
    readonly reason?: string,
  ) {
    super(code);
    this.name = "DiagnosisError";
  }

  /** 返す HTTP の状態。 */
  get status(): 409 | 422 | 429 | 502 {
    return ERROR_STATUS[this.code];
  }
}
