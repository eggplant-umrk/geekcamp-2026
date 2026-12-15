import { describe, expect, it } from "vitest";
import { createApiClient, createFetchers } from "./client";
import { ApiError, isNotFound, isUnauthorized, shouldRetry } from "./errors";

/** api が返すエラーの形（shared の ErrorResponse）で返事する fetch。 */
function failing(status: number, code: string, message: string) {
  return createFetchers(
    createApiClient(
      "http://localhost",
      async () =>
        new Response(JSON.stringify({ error: { code, message } }), {
          status,
          headers: { "content-type": "application/json" },
        }),
    ),
  );
}

describe("エラーの見分け方", () => {
  it("診断がまだ無い人の 404 は、ApiError(not_found) になり、「まだ無い」と見分けられる", async () => {
    const error = await failing(404, "not_found", "見つかりませんでした。")
      .fetchLatestDiagnosis()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(isNotFound(error)).toBe(true);
    expect(isUnauthorized(error)).toBe(false);
  });

  it("401 は「ログインが切れた」と見分けられる。ほかのエラーは見分けない", async () => {
    const error = await failing(401, "unauthorized", "ログインしてください。")
      .fetchNotebook()
      .catch((e: unknown) => e);
    expect(isUnauthorized(error)).toBe(true);
    expect(isNotFound(error)).toBe(false);
    expect(isNotFound(new ApiError("上限", 429, "rate_limited"))).toBe(false);
    expect(isNotFound(new Error("つながらない"))).toBe(false);
  });
});

describe("取り直しの決まり", () => {
  it("4xx は取り直さず、サーバーの失敗と通信の失敗は 2 回まで取り直す", () => {
    expect(shouldRetry(0, new ApiError("まだ無い", 404, "not_found"))).toBe(false);
    expect(shouldRetry(0, new ApiError("ログイン", 401, "unauthorized"))).toBe(false);
    expect(shouldRetry(0, new ApiError("失敗", 503))).toBe(true);
    expect(shouldRetry(1, new TypeError("fetch failed"))).toBe(true);
    expect(shouldRetry(2, new TypeError("fetch failed"))).toBe(false);
  });
});
