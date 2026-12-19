import { describe, expect, it } from "vitest";
import {
  FALLBACK_LINE,
  finishingPercent,
  gatherStrength,
  MIN_WAIT_MS,
  RETRYING_LINE,
  reducedMotionProgress,
  SLOW_AFTER_SEC,
  SLOW_LINE,
  slowLine,
  statusLine,
  WAITING_LIMIT,
  waitingLine,
  waitingPercent,
} from "./progress";

describe("待ち時間の数字", () => {
  it("0 から増え、返事が来るまでは上限を超えない", () => {
    expect(waitingPercent(0)).toBe(0);
    expect(waitingPercent(3000)).toBeGreaterThan(waitingPercent(1000));
    expect(waitingPercent(10 * 60 * 1000)).toBeLessThanOrEqual(WAITING_LIMIT);
  });

  it("返事が来たら 100 まで進み、それを超えない", () => {
    expect(finishingPercent(70, 0, 700)).toBe(70);
    expect(finishingPercent(70, 700, 700)).toBe(100);
    expect(finishingPercent(70, 9999, 700)).toBe(100);
  });

  it("一言は数字に合わせて変わる", () => {
    expect(statusLine(0)).toBe("活動を読んでいます");
    expect(statusLine(50)).toBe("根拠を数えています");
    expect(statusLine(100)).toBe("ほめ言葉を書いています");
  });

  it("光の粒は終わりに近づくと集まる", () => {
    expect(gatherStrength(0)).toBe(0);
    expect(gatherStrength(80)).toBeCloseTo(0.5);
    expect(gatherStrength(100)).toBe(1);
  });
});

describe("動きを減らす設定のときの待ち時間", () => {
  it("返事が来るまでは数え上げず、100 にもしない", () => {
    expect(reducedMotionProgress(false)).toEqual({ percent: 0, complete: false });
  });

  it("返事が来たら、すぐ 100 で結果へ移る（最短の待ち時間も、100 へ進める動きも無い）", () => {
    expect(reducedMotionProgress(true)).toEqual({ percent: 100, complete: true });
  });
});

describe("時間がかかっているときの一言", () => {
  const afterMs = SLOW_AFTER_SEC * 1000;

  it("閾値の前は出ない（null）", () => {
    expect(slowLine(0)).toBeNull();
    expect(slowLine(afterMs - 1)).toBeNull();
  });

  it("閾値のあとは一言が出る", () => {
    expect(slowLine(afterMs)).toBe(SLOW_LINE);
    expect(slowLine(afterMs * 3)).toBe(SLOW_LINE);
    expect(waitingLine(89, "sending", afterMs)).toBe(SLOW_LINE);
  });

  it("送り直している間の一言（retrying・fallback）は、遅い一言に上書きされない", () => {
    expect(waitingLine(89, "retrying", afterMs * 2)).not.toBe(SLOW_LINE);
    expect(waitingLine(89, "fallback", afterMs * 2)).not.toBe(SLOW_LINE);
    expect(waitingLine(89, "retrying", afterMs * 2)).toBe(RETRYING_LINE);
    expect(waitingLine(89, "fallback", afterMs * 2)).toBe(FALLBACK_LINE);
  });

  it("見本のモード（約 5 秒）では閾値に届かず、出ない", () => {
    const demoMs = 5000;
    expect(demoMs).toBeGreaterThan(MIN_WAIT_MS);
    expect(slowLine(demoMs)).toBeNull();
    expect(waitingLine(waitingPercent(demoMs), "sending", demoMs)).toBe(
      statusLine(waitingPercent(demoMs)),
    );
  });
});
