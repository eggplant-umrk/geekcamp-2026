import { describe, expect, it } from "vitest";
import { difficultyLabel, formatEventDate, formatLabel } from "./eventTicket";

describe("イベントのチケットの表記", () => {
  it("日時は「12.21 SAT 13:00」。日本時間で出す", () => {
    expect(formatEventDate("2026-12-21T13:00:00+09:00")).toBe("12.21 MON 13:00");
    // 時刻の表し方が違っても、日本時間にそろう。
    expect(formatEventDate("2026-12-21T04:00:00Z")).toBe("12.21 MON 13:00");
    expect(formatEventDate("2026-12-19T00:05:00+09:00")).toBe("12.19 SAT 00:05");
  });

  it("開き方と難しさ。分からないものは出さない", () => {
    expect(formatLabel("online")).toBe("オンライン");
    expect(formatLabel("offline")).toBe("会場");
    expect(formatLabel("hybrid")).toBe("オンライン＋会場");
    expect(formatLabel("unknown")).toBeNull();
    expect(difficultyLabel("beginner")).toBe("初心者向け");
    expect(difficultyLabel("unknown")).toBeNull();
  });
});
