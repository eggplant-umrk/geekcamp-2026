import { describe, expect, it } from "vitest";
import { EventSchema, EventSourceNameSchema } from "./event";

const base = {
  id: "evt_board_aichi_startup_battle",
  source: "challenge_board",
  sourceEventId: "aichi-startup-battle",
  title: "あるハッカソン",
  url: "https://example.com/hack",
  startsAt: "2027-01-10T00:00:00+09:00",
  endsAt: null,
  format: "offline",
  place: "愛知県名古屋市",
  tags: ["ハッカソン"],
  difficulty: "intermediate",
  fetchedAt: "2026-12-16T20:00:00Z",
};

describe("EventSchema の取得元", () => {
  it("connpass と challenge_board を通す", () => {
    expect(EventSourceNameSchema.options).toEqual(["connpass", "challenge_board"]);
    expect(EventSchema.safeParse(base).success).toBe(true);
    expect(EventSchema.safeParse({ ...base, source: "connpass" }).success).toBe(true);
  });

  it("締切（deadline）は、日時・null・項目なしのどれでも通す（前からある行は項目が無い）", () => {
    expect(EventSchema.safeParse({ ...base, deadline: "2027-01-05T00:00:00+09:00" }).success).toBe(
      true,
    );
    expect(EventSchema.safeParse({ ...base, deadline: null }).success).toBe(true);
    expect(EventSchema.safeParse(base).success).toBe(true);
    expect(EventSchema.safeParse({ ...base, deadline: "1/5" }).success).toBe(false);
  });

  it("知らない取得元は通さない", () => {
    expect(EventSchema.safeParse({ ...base, source: "other" }).success).toBe(false);
  });
});
