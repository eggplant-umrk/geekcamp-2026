import type { ErrorCode } from "@next-commit/shared";

/**
 * API がエラーを返したときに投げる。message は画面にそのまま出せる日本語の文。
 * code は API が返した code（形が読めなかったときは undefined）。
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: ErrorCode,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** 「まだ無い」（404 not_found）。いちばん新しい診断が無い人は、これが返る。 */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.code === "not_found";
}

/** ログインが無い・切れた（401）。 */
export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.code === "unauthorized");
}

/** 取り直す回数の決まり。画面に出す 4xx（ログイン切れ・まだ無い）は、取り直しても変わらないので待たせない。 */
export function shouldRetry(failureCount: number, error: Error): boolean {
  if (error instanceof ApiError && error.status < 500) return false;
  return failureCount < 2;
}
