/**
 * 診断を作る途中で起きた、返す形の決まったエラー。
 * app.ts の onError が status とコードをそのまま返す。
 */
export class DiagnosisError extends Error {
  constructor(
    /** 返す HTTP の状態。 */
    readonly status: 422 | 429 | 502,
    /** 機械が読む短い名前。 */
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DiagnosisError";
  }
}
