import type { Evidence } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import { evidenceLabel } from "./evidence";

function answer(title: string): Evidence {
  return {
    id: "ev_answer_best_work",
    kind: "answer",
    title,
    occurredAt: "2026-12-01T09:00:00+09:00",
    questionId: "q_best_work",
    questionText: title,
    answerText: "時間割",
  };
}

describe("evidenceLabel", () => {
  it("質問への回答は、全角のかっこの中の説明を出さない", () => {
    const title = "いちばん力を入れて作ったものは何ですか（GitHub に無くてもよい。一言で）";
    expect(evidenceLabel(answer(title))).toBe("いちばん力を入れて作ったものは何ですか");
  });

  it("半角のかっこの中の説明も出さない", () => {
    expect(evidenceLabel(answer("作ったもの (一言で)"))).toBe("作ったもの");
  });

  it("かっこが無ければそのまま", () => {
    expect(evidenceLabel(answer("どんな場なら出てみたいですか"))).toBe(
      "どんな場なら出てみたいですか",
    );
  });

  it("全部がかっこのときは、もとの文を返す", () => {
    expect(evidenceLabel(answer("（一言で）"))).toBe("（一言で）");
  });

  it("質問への回答でない根拠は、題をそのまま出す", () => {
    const repo: Evidence = {
      id: "ev_github_repo_1",
      kind: "github_repo",
      title: "todo-app（授業）",
      occurredAt: "2026-12-01T09:00:00+09:00",
      repoFullName: "example/todo-app",
      url: "https://github.com/example/todo-app",
      commitCount: 3,
      languages: [],
      hasReadme: true,
    };
    expect(evidenceLabel(repo)).toBe("todo-app（授業）");
  });
});
