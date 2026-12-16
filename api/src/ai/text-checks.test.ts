import { type Diagnosis, DiagnosisSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import example from "../../../shared/examples/some-activity.json";
import { validatePraiseOutput } from "./praise";
import { findTextProblems } from "./text-checks";

const diagnosis: Diagnosis = DiagnosisSchema.parse(example);
const input = { evidences: diagnosis.evidences, eventCandidates: diagnosis.eventCandidates };
const { model: _model, ...goodBody } = diagnosis.ai;
const firstId = diagnosis.evidences[0]?.id ?? "";

/** ほめる点の 1 つ目の文だけを差し替えた出力。 */
function withPraise(text: string) {
  return { ...goodBody, praises: [{ text, evidenceIds: [firstId] }] };
}

describe("AI の文の中身の確かめ", () => {
  it("見本の出力には、問題が無い", () => {
    expect(findTextProblems(goodBody, input)).toEqual([]);
  });

  it("ほめる点にレベルの話があれば、問題にする", () => {
    for (const text of [
      "今のレベルは 3 です。",
      "Lv3 に届きました。",
      "Level 3 です。",
      "レベルが上がりました。",
      "レベルが一つ上がりました。",
    ]) {
      const problems = findTextProblems(withPraise(text), input);
      expect(problems.some((problem) => problem.includes("レベルの話"))).toBe(true);
    }
  });

  it("数や判定ではない「レベル」の言い方と、題名の中の「レベル」は、問題にしない", () => {
    for (const text of [
      "初心者とは思えないレベルの高さです。",
      "レベルアップにつながる作品です。",
      "レベルは3年分の経験に負けません。",
    ]) {
      expect(findTextProblems(withPraise(text), input)).toEqual([]);
    }
    const titled = {
      ...input,
      evidences: input.evidences.map((evidence, index) =>
        index === 0 ? { ...evidence, title: "レベル3診断アプリ" } : evidence,
      ),
    };
    expect(findTextProblems(withPraise("「レベル3診断アプリ」を作りました。"), titled)).toEqual([]);
  });

  it("次にやることの中のレベルの話は、問題にしない", () => {
    const body = {
      ...goodBody,
      nextActions: [{ title: "次の一歩", detail: "いまのレベルは 2。次の作品を公開する。" }],
    };
    expect(findTextProblems(body, input)).toEqual([]);
  });

  it("「記事(articles)」のような、JSON の項目名を問題にする", () => {
    const problems = findTextProblems(withPraise("記事(articles)を書いています。"), input);
    expect(problems).toEqual([
      "英語の項目名「articles」が入っている。日本語に言いかえる（JSON の項目名は書かない）",
    ]);
    expect(findTextProblems(withPraise("記事（articles）を書いています。"), input)).toHaveLength(1);
  });

  it("JSON の項目名（commitCount など）を問題にする", () => {
    const problems = findTextProblems(withPraise("commitCount が 10 です。"), input);
    expect(problems.some((problem) => problem.includes("commitCount"))).toBe(true);
  });

  it("根拠 ID・入力にある名前・項目名ではない英語は、問題にしない", () => {
    const title = diagnosis.evidences[0]?.title ?? "";
    expect(findTextProblems(withPraise(`作品を作った（${firstId}）。`), input)).toEqual([]);
    expect(findTextProblems(withPraise(`作品（${title.toLowerCase()}）を作った。`), input)).toEqual(
      [],
    );
    expect(findTextProblems(withPraise("Web アプリ（TypeScript）を作った。"), input)).toEqual([]);
    // 項目名ではない小文字の英語（ツール名など）は、問題にしない。
    expect(findTextProblems(withPraise("ツール（git）を使いこなしています。"), input)).toEqual([]);
  });

  it("validatePraiseOutput も、文の問題で ok: false を返す（作り直しに回る）", () => {
    const checked = validatePraiseOutput(withPraise("レベルは 3 です。"), input, "m");
    expect(checked.ok).toBe(false);
    expect(validatePraiseOutput(goodBody, input, "m").ok).toBe(true);
  });
});
