import type { AiOutput } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import { buildEvalInput, EVAL_CASES } from "./cases";
import { checkOutput, isJapaneseText } from "./checks";

// 偽の出力で、確かめの関数を試す。本物の Claude は呼ばない。

const freshmanCase = EVAL_CASES[0];
if (!freshmanCase) throw new Error("見本の問いが無い");
const { input } = await buildEvalInput(freshmanCase);
const firstEvidence = input.evidences[0];
if (!firstEvidence) throw new Error("見本の根拠が無い");

const good: AiOutput = {
  model: "fake",
  praises: [{ text: "コミットを続けていて、とてもよいです。", evidenceIds: [firstEvidence.id] }],
  gaps: [{ text: "説明の文章がもう少し欲しいです。" }],
  nextActions: [{ title: "README を書く", detail: "使い方を 3 行で書きましょう。" }],
  recommendedEvents: [],
};

describe("問いの入力", () => {
  it("見本の 2 人とも、根拠があり、ほかの人と別の ID を持つ", async () => {
    expect(EVAL_CASES.map((c) => c.id)).toEqual(["freshman", "sophomore"]);
    const ids = new Set(EVAL_CASES.map((c) => c.userId));
    expect(ids.size).toBe(2);
    for (const evalCase of EVAL_CASES) {
      const built = await buildEvalInput(evalCase);
      expect(built.input.evidences.length).toBeGreaterThan(0);
    }
  });
});

describe("checkOutput", () => {
  it("通る例", () => {
    expect(checkOutput(good, input)).toEqual({ ok: true, failed: [], details: [] });
  });

  it("実在しない根拠 ID で落ちる", () => {
    const bad = { ...good, praises: [{ text: "よいです。", evidenceIds: ["ev_not_exist"] }] };
    const result = checkOutput(bad, input);
    expect(result.failed).toEqual(["citedIdsExist"]);
    expect(result.details[0]).toContain("ev_not_exist");
  });

  it("候補に無いイベント ID でも落ちる", () => {
    const bad = {
      ...good,
      recommendedEvents: [{ eventId: "evt_not_exist", reason: "よい会です。" }],
    };
    expect(checkOutput(bad, input).failed).toEqual(["citedIdsExist"]);
  });

  it("ほめる点が無いと落ちる", () => {
    expect(checkOutput({ ...good, praises: [] }, input).failed).toEqual(["hasPraise"]);
  });

  it("根拠 ID の無いほめる点で落ちる", () => {
    const bad = { ...good, praises: [{ text: "よいです。", evidenceIds: [] }] };
    expect(checkOutput(bad, input).failed).toEqual(["hasPraise"]);
  });

  it("次にやることが 0 個・4 個で落ちる", () => {
    const action = { title: "書く", detail: "日記を書きましょう。" };
    expect(checkOutput({ ...good, nextActions: [] }, input).failed).toEqual(["nextActionsCount"]);
    const four = { ...good, nextActions: [action, action, action, action] };
    expect(checkOutput(four, input).failed).toEqual(["nextActionsCount"]);
  });

  it("英語の文で落ちる", () => {
    const bad = {
      ...good,
      praises: [
        { text: "Great job keeping up your commits every day.", evidenceIds: [firstEvidence.id] },
      ],
    };
    const result = checkOutput(bad, input);
    expect(result.failed).toEqual(["japaneseOnly"]);
    expect(result.details[0]).toContain("praises[0].text");
  });

  it("複数が同時に落ちるときは、全部返す", () => {
    const bad = { ...good, praises: [], nextActions: [] };
    expect(checkOutput(bad, input).failed).toEqual(["hasPraise", "nextActionsCount"]);
  });
});

describe("isJapaneseText", () => {
  it("根拠 ID・URL・固有名詞・コードの名前は英字に数えない", () => {
    const nouns = [firstEvidence.title];
    expect(isJapaneseText(`${firstEvidence.id} を引用して、よくできています。`, nouns)).toBe(true);
    expect(isJapaneseText("https://example.com/abc/def を読みましょう。", nouns)).toBe(true);
    expect(isJapaneseText("`useEffect` の使い方を調べましょう。", nouns)).toBe(true);
    expect(isJapaneseText(`${firstEvidence.title} がよいです。`, nouns)).toBe(true);
  });

  it("日本語が 1 文字も無い・英字が多すぎる文は落ちる", () => {
    expect(isJapaneseText("123 456", [])).toBe(false);
    expect(isJapaneseText("This is mostly English with 少し", [])).toBe(false);
  });

  it("日本語が主なら、少しの英単語は許す", () => {
    expect(isJapaneseText("毎日 commit できていて、続ける力がとてもあります。", [])).toBe(true);
  });
});
