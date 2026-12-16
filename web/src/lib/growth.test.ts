import { describe, expect, it } from "vitest";
import { growthItems, redSegments } from "./growth";

const zero = { githubRepos: 0, githubCommits: 0, articles: 0, eventsAttended: 0 };

describe("伸びの内訳", () => {
  it("0 の項目は出さない。増えたものだけが gains に入る", () => {
    const growth = growthItems({ ...zero, githubCommits: 8, eventsAttended: 1 });
    expect(growth.gains.map((item) => [item.label, item.value])).toEqual([
      ["commit", 8],
      ["イベント参加", 1],
    ]);
    expect(growth.drops).toEqual([]);
    expect(growth.same).toBe(false);
  });

  it("減ったものは drops に分ける（赤くしない側）", () => {
    const growth = growthItems({ ...zero, articles: -1, githubRepos: 2 });
    expect(growth.gains.map((item) => item.key)).toEqual(["githubRepos"]);
    expect(growth.drops.map((item) => [item.key, item.value])).toEqual([["articles", -1]]);
  });

  it("全部 0 なら same", () => {
    expect(growthItems(zero)).toEqual({ gains: [], drops: [], same: true });
  });
});

describe("レベルのものさし", () => {
  it("前回から今回までに上がった線だけを赤くする", () => {
    expect(redSegments(1, 3)).toEqual([true, true, false, false]);
    expect(redSegments(2, 3)).toEqual([false, true, false, false]);
    expect(redSegments(4, 5)).toEqual([false, false, false, true]);
  });

  it("初めて・同じ・下がったときは赤くしない", () => {
    expect(redSegments(null, 2)).toEqual([false, false, false, false]);
    expect(redSegments(3, 3)).toEqual([false, false, false, false]);
    expect(redSegments(4, 2)).toEqual([false, false, false, false]);
  });
});
