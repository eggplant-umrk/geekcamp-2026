import { describe, expect, it } from "vitest";
import answersOnly from "../examples/answers-only.json" with { type: "json" };
import brokenUnknownEvidence from "../examples/broken-unknown-evidence-id.json" with {
  type: "json",
};
import freshmanEmpty from "../examples/freshman-empty.json" with { type: "json" };
import someActivity from "../examples/some-activity.json" with { type: "json" };
import { DiagnosisSchema } from "./index";

/** 例をまるごとコピーする（もとの例を書き換えないため）。 */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** 例をコピーして、少しだけ壊す。 */
function broken<T>(example: T, breakIt: (copy: T) => void): T {
  const copy = clone(example);
  breakIt(copy);
  return copy;
}

/** 弾かれた理由の場所（path）を、文字にして返す。 */
function issuePaths(value: unknown): string[] {
  const result = DiagnosisSchema.safeParse(value);
  if (result.success) return [];
  return result.error.issues.map((issue) => issue.path.join("."));
}

describe("例の JSON が形に合う", () => {
  it("公開の活動が 0 件で、根拠が本人の答えだけの人（Q43）", () => {
    const result = DiagnosisSchema.safeParse(answersOnly);
    expect(result.error?.issues).toBeUndefined();
    expect(result.data?.level.level).toBe(1);
    expect(
      result.data?.evidences.every((e) => e.kind === "answer" || e.kind === "self_report"),
    ).toBe(true);
  });

  it("GitHub がほぼ空の1年生", () => {
    const result = DiagnosisSchema.safeParse(freshmanEmpty);
    expect(result.error?.issues).toBeUndefined();
    expect(result.success).toBe(true);
    expect(result.data?.diff).toBeNull();
    expect(result.data?.level.level).toBe(1);
  });

  it("少し活動がある人（前回との差分つき）", () => {
    const result = DiagnosisSchema.safeParse(someActivity);
    expect(result.error?.issues).toBeUndefined();
    expect(result.success).toBe(true);
    expect(result.data?.diff?.levelChange).toBe(1);
  });
});

describe("壊した JSON は弾かれる", () => {
  it("ファイルで置いた壊れた例：実在しない根拠 ID でほめている", () => {
    expect(issuePaths(brokenUnknownEvidence)).toEqual(["ai.praises.0.evidenceIds.0"]);
  });

  it("ほめる点が、実在しない根拠 ID を引用している", () => {
    const value = broken(someActivity, (copy) => {
      copy.ai.praises[0]?.evidenceIds.push("ev_github_repo_99");
    });
    expect(issuePaths(value)).toEqual(["ai.praises.0.evidenceIds.1"]);
  });

  it("ほめる点が1つも無い", () => {
    const value = broken(freshmanEmpty, (copy) => {
      copy.ai.praises = [];
    });
    expect(issuePaths(value)).toEqual(["ai.praises"]);
  });

  it("ほめる点に、根拠 ID が1つも無い", () => {
    const value = broken(freshmanEmpty, (copy) => {
      const praise = copy.ai.praises[0];
      if (praise) praise.evidenceIds = [];
    });
    expect(issuePaths(value)).toEqual(["ai.praises.0.evidenceIds"]);
  });

  it("おすすめイベントが、候補に無いイベント ID を指している", () => {
    const value = broken(freshmanEmpty, (copy) => {
      const recommended = copy.ai.recommendedEvents[0];
      if (recommended) recommended.eventId = "evt_connpass_999999";
    });
    expect(issuePaths(value)).toEqual(["ai.recommendedEvents.0.eventId"]);
  });

  it("次にやることが4つある", () => {
    const value = broken(someActivity, (copy) => {
      copy.ai.nextActions.push({ title: "4つ目", detail: "多すぎる" });
    });
    expect(issuePaths(value)).toEqual(["ai.nextActions"]);
  });

  it("差分の「新しい根拠」が、実在しない根拠 ID を指している", () => {
    const value = broken(someActivity, (copy) => {
      copy.diff.newEvidenceIds.push("ev_article_99");
    });
    // 足した ID は配列の最後に入るので、見本の長さから位置を決める。
    expect(issuePaths(value)).toEqual([
      `diff.newEvidenceIds.${someActivity.diff.newEvidenceIds.length}`,
    ]);
  });

  it("差分のレベルの増減が、今回と前回のレベルの差と合わない", () => {
    const value = broken(someActivity, (copy) => {
      copy.diff.levelChange = 2;
    });
    expect(issuePaths(value)).toEqual(["diff.levelChange"]);
  });

  it("根拠 ID が重なっている", () => {
    const value = broken(freshmanEmpty, (copy) => {
      const second = copy.evidences[1];
      if (second) second.id = "ev_github_repo_1";
    });
    expect(issuePaths(value)).toContain("evidences");
  });

  it("レベルが 1〜5 の外にある", () => {
    const value = broken(freshmanEmpty, (copy) => {
      copy.level.level = 6;
    });
    expect(issuePaths(value)).toEqual(["level.level"]);
  });

  it("形に無い項目が入っている", () => {
    const value = { ...clone(freshmanEmpty), score: 80 };
    expect(DiagnosisSchema.safeParse(value).success).toBe(false);
  });

  it("必ず要る項目（根拠の一覧）が無い", () => {
    const { evidences: _removed, ...value } = clone(freshmanEmpty);
    expect(issuePaths(value)).toContain("evidences");
  });
});
