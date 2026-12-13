import { describe, expect, it } from "vitest";
import {
  ERROR_CODES,
  ERROR_MESSAGES,
  ERROR_STATUS,
  ErrorCodeSchema,
  ErrorResponseSchema,
  errorResponse,
} from "./error";

describe("エラーの形", () => {
  it("どの code にも、決まった日本語の文と HTTP の状態がある（漏れも余りも無い）", () => {
    expect(Object.keys(ERROR_MESSAGES).sort()).toEqual([...ERROR_CODES].sort());
    expect(Object.keys(ERROR_STATUS).sort()).toEqual([...ERROR_CODES].sort());
    for (const code of ERROR_CODES) {
      // 画面にそのまま出せる日本語の文（句点で終わる）。
      expect(ERROR_MESSAGES[code]).toMatch(/[ぁ-ん]/);
      expect(ERROR_MESSAGES[code]).toMatch(/。$/);
      expect(ERROR_STATUS[code]).toBeGreaterThanOrEqual(400);
    }
  });

  it("決まった文が仕様どおり", () => {
    expect(ERROR_MESSAGES.unauthorized).toBe("ログインしてください。");
    expect(ERROR_MESSAGES.forbidden_login).toBe("自分の GitHub アカウントだけ診断できます。");
    expect(ERROR_MESSAGES.not_found).toBe("見つかりませんでした。");
    expect(ERROR_MESSAGES.rate_limited).toBe("今日の診断はここまでです。明日また試してください。");
    expect(ERROR_MESSAGES.rate_limited_hourly).toBe(
      "短い時間に何度も診断しました。少し時間をおいてから試してください。",
    );
    expect(ERROR_STATUS.rate_limited_hourly).toBe(429);
  });

  it("errorResponse は { error: { code, message } } を作り、ErrorResponseSchema に通る", () => {
    for (const code of ERROR_CODES) {
      const body = errorResponse(code);
      expect(ErrorResponseSchema.parse(body)).toEqual({
        error: { code, message: ERROR_MESSAGES[code] },
      });
    }
  });

  it("知らない code や、余計な項目は弾く", () => {
    expect(ErrorCodeSchema.safeParse("something_else").success).toBe(false);
    expect(
      ErrorResponseSchema.safeParse({ error: { code: "unknown", message: "あ" } }).success,
    ).toBe(false);
    expect(
      ErrorResponseSchema.safeParse({ error: { code: "not_found", message: "あ", extra: 1 } })
        .success,
    ).toBe(false);
    const empty = { error: { code: "not_found", message: "" } };
    expect(ErrorResponseSchema.safeParse(empty).success).toBe(false);
  });
});
