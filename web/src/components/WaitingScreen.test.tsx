import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { WaitingScreen } from "./WaitingScreen";

// vitest には "@/" の別名が無いので、WaitingScreen が読む 2 つを差し替える（この確かめは class だけを見る）。
vi.mock("@/lib/particleGather", () => ({ particleGather: { value: 0 } }));
vi.mock("@/lib/progress", () => ({
  FINISH_MS: 0,
  MIN_WAIT_MS: 0,
  finishingPercent: () => 0,
  gatherStrength: () => 0,
  reducedMotionProgress: () => ({ percent: 0, complete: false }),
  waitingLine: () => "",
  waitingPercent: () => 0,
}));

describe("待ち時間の画面", () => {
  it("一番外の要素に select-none と cursor-default が付く（I 形カーソルのちらつきを防ぐ）", () => {
    const html = renderToStaticMarkup(<WaitingScreen done={false} onComplete={() => {}} />);
    const outer = html.match(/^<div class="([^"]*)"/);
    expect(outer?.[1]).toContain("select-none");
    expect(outer?.[1]).toContain("cursor-default");
  });
});
