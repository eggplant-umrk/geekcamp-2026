import type { Evidence, SavedPraise } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import { countByKind, EVIDENCE_KINDS, isNewPraise, praiseCopyText } from "./notebook";

const repo: Evidence = {
  id: "ev_github_repo_1",
  kind: "github_repo",
  title: "todo-app",
  occurredAt: "2026-12-01T09:00:00+09:00",
  repoFullName: "example/todo-app",
  url: "https://github.com/example/todo-app",
  commitCount: 3,
  languages: [],
  hasReadme: true,
};
const answer: Evidence = {
  id: "ev_answer_best_work",
  kind: "answer",
  title: "作ったもの",
  occurredAt: "2026-12-01T09:00:00+09:00",
  questionId: "q_best_work",
  questionText: "作ったもの",
  answerText: "時間割",
};

function saved(evidences: SavedPraise["evidences"]): SavedPraise {
  return {
    id: "sp_1",
    diagnosisId: "dg_1",
    savedAt: "2026-12-10T12:00:00+09:00",
    praise: { text: "よくできました", evidenceIds: evidences.map((item) => item.id) },
    evidences,
  };
}

describe("話せるネタ帳の計算", () => {
  it("種類は shared の根拠の形から決まる", () => {
    expect(EVIDENCE_KINDS).toEqual([
      "github_repo",
      "article",
      "event_attendance",
      "answer",
      "self_report",
    ]);
  });

  it("種類ごとに、ほめ言葉の数を数える", () => {
    const list = [saved([repo, { ...repo, id: "ev_github_repo_2" }]), saved([repo, answer])];
    expect(countByKind(list, "all")).toBe(2);
    expect(countByKind(list, "github_repo")).toBe(2);
    expect(countByKind(list, "answer")).toBe(1);
    expect(countByKind(list, "article")).toBe(0);
  });

  it("保存して 3 日以内なら新しい", () => {
    const at = "2026-12-10T12:00:00+09:00";
    const base = Date.parse(at);
    const day = 24 * 60 * 60 * 1000;
    expect(isNewPraise(at, base + 3 * day)).toBe(true);
    expect(isNewPraise(at, base + 3 * day + 1)).toBe(false);
  });

  it("コピーする文に、ほめ言葉と根拠の題名・url を入れる", () => {
    expect(praiseCopyText(saved([repo, answer]))).toBe(
      "よくできました\n\n根拠\n- GitHub：todo-app https://github.com/example/todo-app\n- 質問への回答：作ったもの",
    );
  });
});
