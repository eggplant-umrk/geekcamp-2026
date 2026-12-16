import { afterEach, describe, expect, it } from "vitest";
import { clearDraft, loadDraft, saveDraft } from "./questionDraft";

const form = {
  githubLogin: "octocat",
  extraInterests: "音楽、写真",
  answers: { q1: "A", q2: "b" },
};

describe("questionDraft", () => {
  afterEach(clearDraft);

  it("何も覚えていなければ null", () => {
    expect(loadDraft("")).toBeNull();
  });

  it("覚えた入力を、同じ ?～ なら返す（何度でも読める）", () => {
    saveDraft(form, "?demo=freshman&step=0");
    expect(loadDraft("?demo=freshman&step=0")).toEqual(form);
    expect(loadDraft("?demo=freshman&step=0")).toEqual(form);
  });

  it("2 回目の診断で答えを変えて覚え直すと、新しい値が残る", () => {
    saveDraft(form, "");
    saveDraft({ ...form, answers: { ...form.answers, q1: "B" } }, "");
    expect(loadDraft("")?.answers.q1).toBe("B");
  });

  it("返した値や渡した値を書き換えても、覚えた中身は変わらない", () => {
    const mine = { ...form, answers: { ...form.answers } };
    saveDraft(mine, "");
    mine.answers.q1 = "X";
    const got = loadDraft("");
    if (got) got.answers.q2 = "Y";
    expect(loadDraft("")).toEqual(form);
  });

  it("?～ が違えば捨てる（戻しても出てこない）", () => {
    saveDraft(form, "?demo=freshman&step=0");
    expect(loadDraft("?demo=sophomore")).toBeNull();
    expect(loadDraft("?demo=freshman&step=0")).toBeNull();
  });

  it("消すと読めなくなる（ログアウト）", () => {
    saveDraft(form, "");
    clearDraft();
    expect(loadDraft("")).toBeNull();
  });
});
