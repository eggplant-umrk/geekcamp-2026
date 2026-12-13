import { describe, expect, it } from "vitest";
import notebookExample from "../examples/notebook.json" with { type: "json" };
import savePraiseRequestExample from "../examples/save-praise-request.json" with { type: "json" };
import { NotebookSchema, SavePraiseRequestSchema } from "./index";

/** 例をまるごとコピーする（もとの例を書き換えないため）。 */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** 弾かれた理由の場所（path）を、文字にして返す。 */
function issuePaths(value: unknown): string[] {
  const result = NotebookSchema.safeParse(value);
  if (result.success) return [];
  return result.error.issues.map((issue) => issue.path.join("."));
}

describe("話せるネタ帳の形", () => {
  it("例の JSON が形に合う", () => {
    const result = NotebookSchema.safeParse(notebookExample);
    expect(result.error?.issues).toBeUndefined();
    expect(result.data?.savedPraises).toHaveLength(3);
  });

  it("保存したほめ言葉が 0 個でも形に合う", () => {
    const copy = clone(notebookExample);
    copy.savedPraises = [];
    expect(NotebookSchema.safeParse(copy).success).toBe(true);
  });

  it("実在しない根拠 ID を引用していたら弾く", () => {
    const copy = clone(notebookExample);
    const first = copy.savedPraises[0];
    if (!first) throw new Error("例に保存したほめ言葉が無い");
    first.praise.evidenceIds = ["ev_not_exist"];
    expect(issuePaths(copy)).toContain("savedPraises.0.praise.evidenceIds.0");
  });

  it("保存したほめ言葉の ID が重なっていたら弾く", () => {
    const copy = clone(notebookExample);
    const second = copy.savedPraises[1];
    if (!second) throw new Error("例に保存したほめ言葉が 2 つ無い");
    second.id = "sp_1";
    expect(issuePaths(copy)).toContain("savedPraises.1.id");
  });
});

describe("ネタ帳に保存する入力の形", () => {
  it("例の JSON が形に合う", () => {
    expect(SavePraiseRequestSchema.safeParse(savePraiseRequestExample).success).toBe(true);
  });

  it("番号が負・小数・欠けている・余計な項目があると弾く", () => {
    const base = { diagnosisId: "dg_1", praiseIndex: 0 };
    expect(SavePraiseRequestSchema.safeParse({ ...base, praiseIndex: -1 }).success).toBe(false);
    expect(SavePraiseRequestSchema.safeParse({ ...base, praiseIndex: 0.5 }).success).toBe(false);
    expect(SavePraiseRequestSchema.safeParse({ diagnosisId: "dg_1" }).success).toBe(false);
    expect(SavePraiseRequestSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
    expect(SavePraiseRequestSchema.safeParse({ ...base, diagnosisId: "" }).success).toBe(false);
  });
});
