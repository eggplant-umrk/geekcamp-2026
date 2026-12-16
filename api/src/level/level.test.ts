import type { ActivityCounts } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import { githubResponseToEvidences } from "../evidence/github";
import freshman from "../fixtures/github-freshman.json";
import sophomore from "../fixtures/github-sophomore.json";
import { computeDiff, computeLevel, countActivity, LEVEL_RULE_VERSION } from "./level";

const counts = (c: Partial<ActivityCounts>): ActivityCounts => ({
  githubRepos: 0,
  githubCommits: 0,
  articles: 0,
  eventsAttended: 0,
  ...c,
});

describe("computeLevel の境目", () => {
  const cases: [string, Partial<ActivityCounts>, number][] = [
    ["何も無い", {}, 1],
    ["commit だけ（リポジトリ 0）", { githubCommits: 50 }, 1],
    ["リポジトリ 1・commit 0", { githubRepos: 1 }, 1],
    ["リポジトリ 1・commit 4", { githubRepos: 1, githubCommits: 4 }, 1],
    ["リポジトリ 1・commit 5", { githubRepos: 1, githubCommits: 5 }, 2],
    ["記事 1", { articles: 1 }, 2],
    ["イベント 1", { eventsAttended: 1 }, 2],
    ["リポジトリ 2・commit 19", { githubRepos: 2, githubCommits: 19 }, 2],
    ["リポジトリ 2・commit 20", { githubRepos: 2, githubCommits: 20 }, 3],
    ["リポジトリ 1 と記事 1", { githubRepos: 1, articles: 1 }, 3],
    ["記事 1 とイベント 1", { articles: 1, eventsAttended: 1 }, 3],
    ["リポジトリ 4・commit 99・記事 1", { githubRepos: 4, githubCommits: 99, articles: 1 }, 3],
    ["リポジトリ 4・commit 100・記事なし", { githubRepos: 4, githubCommits: 100 }, 3],
    ["リポジトリ 3・commit 100・記事 1", { githubRepos: 3, githubCommits: 100, articles: 1 }, 3],
    ["リポジトリ 4・commit 100・記事 1", { githubRepos: 4, githubCommits: 100, articles: 1 }, 4],
    [
      "リポジトリ 4・commit 100・イベント 1",
      { githubRepos: 4, githubCommits: 100, eventsAttended: 1 },
      4,
    ],
    [
      "レベル 5 の一歩手前（イベント 2）",
      { githubRepos: 8, githubCommits: 300, articles: 3, eventsAttended: 2 },
      4,
    ],
    [
      "レベル 5 の一歩手前（commit 299）",
      { githubRepos: 8, githubCommits: 299, articles: 3, eventsAttended: 3 },
      4,
    ],
    ["レベル 5", { githubRepos: 8, githubCommits: 300, articles: 3, eventsAttended: 3 }, 5],
  ];
  it.each(cases)("%s → %i", (_name, partial, expected) => {
    expect(computeLevel(counts(partial)).level).toBe(expected);
  });

  it("規則の版と数が入る", () => {
    const result = computeLevel(counts({ githubRepos: 1, githubCommits: 5 }));
    expect(result.ruleVersion).toBe(LEVEL_RULE_VERSION);
    expect(result.counts.githubRepos).toBe(1);
  });
});

describe("見本 2 人", () => {
  const freshmanEvidences = githubResponseToEvidences(freshman);
  const sophomoreEvidences = githubResponseToEvidences(sophomore);

  it("1 年生：リポジトリ 1・commit 3 でレベル 1", () => {
    expect(countActivity(freshmanEvidences)).toEqual(counts({ githubRepos: 1, githubCommits: 3 }));
    expect(computeLevel(countActivity(freshmanEvidences)).level).toBe(1);
  });

  it("2 年生：リポジトリ 4・commit 55 でレベル 3", () => {
    expect(countActivity(sophomoreEvidences)).toEqual(
      counts({ githubRepos: 4, githubCommits: 55 }),
    );
    expect(computeLevel(countActivity(sophomoreEvidences)).level).toBe(3);
  });
});

describe("computeDiff", () => {
  const empty = computeLevel(countActivity([]));
  const freshmanEvidences = githubResponseToEvidences(freshman);
  const withRepo = computeLevel(countActivity(freshmanEvidences));

  it("1 年生がリポジトリを 1 つ足しても、commit 3 ではレベル 1 のまま", () => {
    const diff = computeDiff(
      { level: withRepo, evidences: freshmanEvidences },
      { diagnosisId: "dg_prev", level: empty, evidenceIds: [] },
    );
    expect(diff).toEqual({
      previousDiagnosisId: "dg_prev",
      previousLevel: 1,
      levelChange: 0,
      countsDelta: { githubRepos: 1, githubCommits: 3, articles: 0, eventsAttended: 0 },
      newEvidenceIds: freshmanEvidences.map((e) => e.id),
    });
  });

  it("previous が null なら null", () => {
    expect(computeDiff({ level: withRepo, evidences: freshmanEvidences }, null)).toBeNull();
  });

  it("前回と規則の版が違う（数え方が違う）ときは null（意味の無い差を出さない）", () => {
    const oldVersion = { ...empty, ruleVersion: "2026-12-12-v2" };
    expect(oldVersion.ruleVersion).not.toBe(LEVEL_RULE_VERSION);
    expect(
      computeDiff(
        { level: withRepo, evidences: freshmanEvidences },
        { diagnosisId: "dg_prev", level: oldVersion, evidenceIds: [] },
      ),
    ).toBeNull();
  });

  it("数が減ったら負の数になり、前回にある ID は新しくない", () => {
    const sophomoreEvidences = githubResponseToEvidences(sophomore);
    const before = computeLevel(countActivity(sophomoreEvidences));
    const diff = computeDiff(
      { level: withRepo, evidences: freshmanEvidences },
      {
        diagnosisId: "dg_prev",
        level: before,
        evidenceIds: sophomoreEvidences.map((e) => e.id),
      },
    );
    expect(diff?.levelChange).toBe(-2);
    expect(diff?.countsDelta).toEqual({
      githubRepos: -3,
      githubCommits: -52,
      articles: 0,
      eventsAttended: 0,
    });
    expect(diff?.newEvidenceIds).toEqual(freshmanEvidences.map((e) => e.id));
  });
});
