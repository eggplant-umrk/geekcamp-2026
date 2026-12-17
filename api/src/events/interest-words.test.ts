import { describe, expect, it } from "vitest";
import { QUESTIONS } from "../questions/questions";
import { INTEREST_WORDS, wordsForInterest } from "./interest-words";

/** 興味に入れない答え（web/src/lib/diagnosisRequest.ts の NOT_INTERESTS と同じ）。 */
const NOT_INTERESTS = ["まだ決めていない", "まだ分からない"];

describe("選択肢から語への表", () => {
  it("興味に入る 2 つの問いの選択肢は、全部が表にある（選択肢を直したら、表も直す）", () => {
    const choices = QUESTIONS.filter((q) => ["q_interest_area", "q_event_style"].includes(q.id))
      .flatMap((q) => (q.answerType === "choice" ? q.choices : []))
      .filter((choice) => !NOT_INTERESTS.includes(choice));
    expect(choices.length).toBeGreaterThan(0);
    for (const choice of choices) expect(Object.keys(INTEREST_WORDS)).toContain(choice);
  });

  it("表に無い語は、その語のまま", () => {
    expect(wordsForInterest("TypeScript")).toEqual(["TypeScript"]);
  });
});

describe("当たりすぎない", () => {
  it("掲示板の種類のタグ（技術イベント・ハッカソン・コンテスト）を、勉強会の語に入れない", () => {
    expect(INTEREST_WORDS["聞くだけの勉強会"]).not.toContain("技術イベント");
  });
});
