import { describe, expect, it } from "vitest";
import { createPraiseWriter, type UsageLimiter } from "../ai/praise";
import { jstDay } from "../ingest/connpass";
import { canConsumeAtAll } from "./drizzle-usage";

// 未確認：本物の DB（ai_usage の on conflict do update、ingest_runs）での動き。
// ここでは DB につながないで書ける所だけ確かめる。

describe("日本時間の日付", () => {
  it("UTC 14:59 はまだ同じ日、15:00 で次の日になる", () => {
    expect(jstDay(new Date("2026-12-12T14:59:59Z"))).toBe("2026-12-12");
    expect(jstDay(new Date("2026-12-12T15:00:00Z"))).toBe("2026-12-13");
  });
});

describe("上限の判定", () => {
  it("上限が 0 以下なら使えない", () => {
    expect(canConsumeAtAll(0)).toBe(false);
    expect(canConsumeAtAll(-1)).toBe(false);
    expect(canConsumeAtAll(1)).toBe(true);
  });
});

describe("Promise を返す limiter", () => {
  it("false を返す limiter なら、Claude を呼ばずに上限として返す", async () => {
    const limiter: UsageLimiter = {
      tryConsume: async () => false,
      hasRemaining: async () => false,
    };
    const writer = createPraiseWriter({
      // 呼ばれたら失敗させる。
      client: {
        messages: {
          create: () => {
            throw new Error("呼ばれてはいけない");
          },
        },
      } as never,
      limiter,
    });
    const result = await writer.writePraise({
      userId: "u",
      evidences: [],
      level: {} as never,
      diff: null,
      eventCandidates: [],
    });
    expect(result.ok).toBe(false);
    expect(result.attempts).toBe(0);
  });
});
