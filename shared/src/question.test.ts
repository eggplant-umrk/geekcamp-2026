import { describe, expect, it } from "vitest";
import requestExample from "../examples/diagnosis-request-with-answers.json" with { type: "json" };
import questionsExample from "../examples/questions.json" with { type: "json" };
import {
  ANSWER_TEXT_MAX_LENGTH,
  AnswerSchema,
  CreateDiagnosisRequestSchema,
  QuestionListSchema,
} from "./index";

describe("AI の短い質問の形", () => {
  it("問いの一覧の例が形に合う（短い文と選ぶ形）", () => {
    const result = QuestionListSchema.safeParse(questionsExample);
    expect(result.error?.issues).toBeUndefined();
    expect(result.data?.questions.map((q) => q.answerType)).toEqual([
      "choice",
      "choice",
      "text",
      "choice",
      "text",
      "choice",
      "choice",
      "choice",
    ]);
  });

  it("選ぶ形で選択肢が無いと弾く", () => {
    const broken = { questions: [{ id: "q_a", text: "問い", answerType: "choice" }] };
    expect(QuestionListSchema.safeParse(broken).success).toBe(false);
  });

  it("問いの ID が重なっていたら弾く", () => {
    const q = { id: "q_a", text: "問い", answerType: "text" };
    expect(QuestionListSchema.safeParse({ questions: [q, q] }).success).toBe(false);
  });

  it("答え付きの診断の入力の例が形に合う", () => {
    const result = CreateDiagnosisRequestSchema.safeParse(requestExample);
    expect(result.error?.issues).toBeUndefined();
    expect(result.data?.answers).toHaveLength(2);
  });

  it("答えを省いた入力も形に合う", () => {
    expect(
      CreateDiagnosisRequestSchema.safeParse({ githubLogin: "example", interests: [] }).success,
    ).toBe(true);
  });

  it("GitHub の login の形（英数字とハイフン・39 文字まで・先頭はハイフン以外）", () => {
    const parse = (githubLogin: string) =>
      CreateDiagnosisRequestSchema.safeParse({ githubLogin, interests: [] }).success;
    for (const ok of ["a", "Example-User1", "a".repeat(39), "1abc"]) expect(parse(ok)).toBe(true);
    for (const bad of ["", "-a", "a b", "a_b", "a/b", "日本語", "a".repeat(40)]) {
      expect(parse(bad), bad).toBe(false);
    }
  });

  it("興味の 1 語は 50 文字まで", () => {
    const parse = (word: string) =>
      CreateDiagnosisRequestSchema.safeParse({ githubLogin: "example", interests: [word] }).success;
    expect(parse("あ".repeat(50))).toBe(true);
    expect(parse("あ".repeat(51))).toBe(false);
  });

  it("空の答え・長すぎる答えは弾く", () => {
    expect(AnswerSchema.safeParse({ questionId: "q_a", answerText: "   " }).success).toBe(false);
    const tooLong = "あ".repeat(ANSWER_TEXT_MAX_LENGTH + 1);
    expect(AnswerSchema.safeParse({ questionId: "q_a", answerText: tooLong }).success).toBe(false);
    const ok = "あ".repeat(ANSWER_TEXT_MAX_LENGTH);
    expect(AnswerSchema.safeParse({ questionId: "q_a", answerText: ok }).success).toBe(true);
  });
});
