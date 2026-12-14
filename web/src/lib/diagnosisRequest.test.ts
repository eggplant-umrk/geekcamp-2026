import type { Question } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import { buildDiagnosisRequest } from "./diagnosisRequest";

const questions: Question[] = [
  { id: "q_interest_area", text: "分野", answerType: "choice", choices: ["Web", "AI"] },
  { id: "q_best_work", text: "作ったもの", answerType: "text" },
];

const form = { githubLogin: " example ", extraInterests: "", answers: {} };

describe("診断を作る入力", () => {
  it("飛ばした問いは送らず、選んだ分野と追加の語を興味にする", () => {
    const result = buildDiagnosisRequest(
      {
        ...form,
        extraInterests: "ゲーム、Web, 競プロ",
        answers: { q_interest_area: "Web", q_best_work: "   " },
      },
      questions,
    );
    expect(result).toEqual({
      ok: true,
      request: {
        githubLogin: "example",
        interests: ["Web", "ゲーム", "競プロ"],
        answers: [{ questionId: "q_interest_area", answerText: "Web" }],
      },
    });
  });

  it("「まだ決めていない」は興味に入れない", () => {
    const result = buildDiagnosisRequest(
      { ...form, answers: { q_interest_area: "まだ決めていない" } },
      questions,
    );
    expect(result.ok && result.request.interests).toEqual([]);
  });

  it("出てみたい場の答えも興味に入れ、「まだ分からない」は入れない", () => {
    const withEvent: Question[] = [
      ...questions,
      {
        id: "q_event_style",
        text: "場",
        answerType: "choice",
        choices: ["勉強会", "まだ分からない"],
      },
    ];
    const chosen = buildDiagnosisRequest(
      { ...form, answers: { q_interest_area: "AI", q_event_style: "勉強会" } },
      withEvent,
    );
    expect(chosen.ok && chosen.request.interests).toEqual(["AI", "勉強会"]);
    const unknown = buildDiagnosisRequest(
      { ...form, answers: { q_event_style: "まだ分からない" } },
      withEvent,
    );
    expect(unknown.ok && unknown.request.interests).toEqual([]);
  });

  it("名前が無い・形が違う・興味が多すぎるときは、直す所の文を返す", () => {
    expect(buildDiagnosisRequest({ ...form, githubLogin: "" }, questions).ok).toBe(false);
    expect(buildDiagnosisRequest({ ...form, githubLogin: "-x" }, questions).ok).toBe(false);
    expect(buildDiagnosisRequest({ ...form, extraInterests: "a,b,c,d,e,f" }, questions).ok).toBe(
      false,
    );
  });
});
