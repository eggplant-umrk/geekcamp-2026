import { describe, expect, it } from "vitest";
import { formatEventStart } from "./eventTime";

describe("formatEventStart", () => {
  it("月/日（曜日）時:分の形で出す", () => {
    expect(formatEventStart("2027-01-15T18:30:00+09:00")).toBe("1/15（金）18:30");
    expect(formatEventStart("2026-12-18T18:30:00+09:00")).toBe("12/18（金）18:30");
  });

  it("時と分は 2 けた、月と日は 0 を付けない", () => {
    expect(formatEventStart("2027-01-05T09:05:00+09:00")).toBe("1/5（火）09:05");
  });

  it("ほかの時間帯で書かれた時刻も、日本時間で出す", () => {
    expect(formatEventStart("2027-01-14T10:00:00Z")).toBe("1/14（木）19:00");
    expect(formatEventStart("2027-01-14T20:00:00Z")).toBe("1/15（金）05:00");
  });

  it("時刻なし（日本時間の 0:00）は、日付だけを出す", () => {
    expect(formatEventStart("2027-01-15T00:00:00+09:00")).toBe("1/15（金）");
    expect(formatEventStart("2027-01-14T15:00:00Z")).toBe("1/15（金）");
  });

  it("0:00 でなければ、0 時台でも時刻を出す", () => {
    expect(formatEventStart("2027-01-15T00:30:00+09:00")).toBe("1/15（金）00:30");
  });

  it("日時として読めない文字は、そのまま返す", () => {
    expect(formatEventStart("未定")).toBe("未定");
  });
});
