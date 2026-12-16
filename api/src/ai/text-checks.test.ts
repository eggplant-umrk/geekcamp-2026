import { type Diagnosis, DiagnosisSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import example from "../../../shared/examples/some-activity.json";
import { validatePraiseOutput } from "./praise";
import { findTextNotices } from "./text-checks";

const diagnosis: Diagnosis = DiagnosisSchema.parse(example);
const input = { evidences: diagnosis.evidences, eventCandidates: diagnosis.eventCandidates };
const { model: _model, ...goodBody } = diagnosis.ai;
const firstId = diagnosis.evidences[0]?.id ?? "";

/** ほめる点の 1 つ目の文だけを差し替えた出力。 */
function withPraise(text: string) {
  return { ...goodBody, praises: [{ text, evidenceIds: [firstId] }] };
}

describe("AI の文の中身（弾かずにログに残す種類を返す）", () => {
  it("見本の出力には、何も無い", () => {
    expect(findTextNotices(goodBody, input)).toEqual([]);
  });

  it("ほめる点にレベルの数や上がり下がりの説明があれば、praise_level_mention", () => {
    for (const text of [
      "今のレベルは 3 です。",
      "Lv3 に届きました。",
      "Level 3 です。",
      "レベルが上がりました。",
      "レベルが一つ上がりました。",
    ]) {
      expect(findTextNotices(withPraise(text), input)).toEqual(["praise_level_mention"]);
    }
  });

  it("数や判定ではない「レベル」の言い方と、題名の中の「レベル」は、何も返さない", () => {
    for (const text of [
      "初心者とは思えないレベルの高さです。",
      "レベルアップにつながる作品です。",
      "レベルは3年分の経験に負けません。",
    ]) {
      expect(findTextNotices(withPraise(text), input)).toEqual([]);
    }
    const titled = {
      ...input,
      evidences: input.evidences.map((evidence, index) =>
        index === 0 ? { ...evidence, title: "レベル3診断アプリ" } : evidence,
      ),
    };
    expect(findTextNotices(withPraise("「レベル3診断アプリ」を作りました。"), titled)).toEqual([]);
  });

  it("次にやることの中のレベルの話は、何も返さない", () => {
    const body = {
      ...goodBody,
      nextActions: [{ title: "次の一歩", detail: "いまのレベルは 2。次の作品を公開する。" }],
    };
    expect(findTextNotices(body, input)).toEqual([]);
  });

  it("「記事(articles)」や commitCount のような JSON の項目名は、praise_json_key", () => {
    expect(findTextNotices(withPraise("記事(articles)を書いています。"), input)).toEqual([
      "praise_json_key",
    ]);
    expect(findTextNotices(withPraise("commitCount が 10 です。"), input)).toEqual([
      "praise_json_key",
    ]);
    // 何回呼んでも同じ（g の付いた正規表現の lastIndex に左右されない）。
    expect(findTextNotices(withPraise("記事（articles）を書いています。"), input)).toEqual([
      "praise_json_key",
    ]);
  });

  it("根拠 ID・入力にある名前・項目名ではない英語は、何も返さない", () => {
    const title = diagnosis.evidences[0]?.title ?? "";
    expect(findTextNotices(withPraise(`作品を作った（${firstId}）。`), input)).toEqual([]);
    expect(findTextNotices(withPraise(`作品（${title}）を作った。`), input)).toEqual([]);
    expect(findTextNotices(withPraise("Web アプリ（TypeScript）を作った。"), input)).toEqual([]);
    expect(findTextNotices(withPraise("ツール（git）を使いこなしています。"), input)).toEqual([]);
  });

  it("レベルの話と項目名の両方があれば、両方を返す", () => {
    expect(findTextNotices(withPraise("レベルは 3 です。articles も 2 本。"), input)).toEqual([
      "praise_level_mention",
      "praise_json_key",
    ]);
  });
});

describe("validatePraiseOutput と文の中身", () => {
  it("文に決まり違いがあっても弾かない（ok: true）。notices に種類が入る", () => {
    const checked = validatePraiseOutput(withPraise("レベルは 3 です。"), input, "m");
    expect(checked).toMatchObject({ ok: true, notices: ["praise_level_mention"] });
  });

  it("見本の出力は ok: true で、notices は空", () => {
    expect(validatePraiseOutput(goodBody, input, "m")).toMatchObject({ ok: true, notices: [] });
  });

  it("根拠 ID の実在の確かめは、今までどおり弾く", () => {
    const body = { ...goodBody, praises: [{ text: "よい", evidenceIds: ["ev_not_exist"] }] };
    expect(validatePraiseOutput(body, input, "m").ok).toBe(false);
  });
});

describe("弾くもの（作り直しに回す）", () => {
  it("文に URL があれば弾く（題名の中の URL でも）", () => {
    for (const text of [
      "詳しくは https://evil.example/x を見てください。",
      "http://example.com もよいです。",
      "www.example.com で公開しています。",
    ]) {
      const checked = validatePraiseOutput(withPraise(text), input, "m");
      expect(checked.ok).toBe(false);
      if (!checked.ok) expect(checked.problems).toContain("文に URL が入っている");
    }
  });

  it("URL ではない「www」や「http」の語は弾かない", () => {
    for (const text of ["HTTP の仕組みを学びました。", "awww.と叫びたくなる作品です。"]) {
      expect(validatePraiseOutput(withPraise(text), input, "m").ok).toBe(true);
    }
  });

  it("空白だけの文は弾く", () => {
    const checked = validatePraiseOutput(withPraise("   "), input, "m");
    expect(checked).toMatchObject({ ok: false, problems: ["空白だけの文がある"] });
  });

  it("同じイベントを 2 回おすすめしたら弾く", () => {
    const eventId = input.eventCandidates[0]?.id ?? "";
    const body = {
      ...goodBody,
      recommendedEvents: [
        { eventId, reason: "よい" },
        { eventId, reason: "とてもよい" },
      ],
    };
    const checked = validatePraiseOutput(body, input, "m");
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.problems).toContain("同じイベントを 2 回選んでいる");
  });

  it("長すぎる文・多すぎる項目は、形の確かめで弾く", () => {
    expect(validatePraiseOutput(withPraise("あ".repeat(301)), input, "m").ok).toBe(false);
    const many = { ...goodBody, praises: Array.from({ length: 6 }, () => goodBody.praises[0]) };
    expect(validatePraiseOutput(many, input, "m").ok).toBe(false);
    const eventId = input.eventCandidates[0]?.id ?? "";
    const events = {
      ...goodBody,
      recommendedEvents: Array.from({ length: 4 }, () => ({ eventId, reason: "よい" })),
    };
    expect(validatePraiseOutput(events, input, "m").ok).toBe(false);
  });

  it("問題の文に、AI の文の中身は入らない", () => {
    const secret = "ひみつの文 https://evil.example";
    const checked = validatePraiseOutput(withPraise(secret), input, "m");
    expect(JSON.stringify(checked)).not.toContain("evil.example");
  });
});
