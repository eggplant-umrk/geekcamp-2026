import { DiagnosisSchema, NotebookSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import diagnosis from "./diagnosis.json" with { type: "json" };
import notebook from "./notebook.json" with { type: "json" };

describe("見本のデータが shared の形に合う", () => {
  it("診断の結果（diagnosis.json）", () => {
    const result = DiagnosisSchema.safeParse(diagnosis);
    expect(result.error?.issues).toBeUndefined();
    expect(result.success).toBe(true);
  });

  it("話せるネタ帳（notebook.json）", () => {
    const result = NotebookSchema.safeParse(notebook);
    expect(result.error?.issues).toBeUndefined();
    expect(result.success).toBe(true);
  });

  it("画面に出すものが、見本に 1 つ以上入っている", () => {
    const parsed = DiagnosisSchema.parse(diagnosis);
    expect(parsed.ai.praises.length).toBeGreaterThan(0);
    expect(parsed.ai.gaps.length).toBeGreaterThan(0);
    expect(parsed.ai.nextActions.length).toBeGreaterThan(0);
    expect(parsed.ai.recommendedEvents.length).toBeGreaterThan(0);
    expect(NotebookSchema.parse(notebook).savedPraises.length).toBeGreaterThan(0);
  });
});
