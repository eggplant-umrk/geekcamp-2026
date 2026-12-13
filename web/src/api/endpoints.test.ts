import { describe, expect, it } from "vitest";
import {
  createDiagnosisRoute,
  latestDiagnosisRoute,
  notebookRoute,
  questionsRoute,
  savePraiseRoute,
} from "../../../api/src/routes/routes";
import { endpoints } from "./endpoints";
import { parseApiMode } from "./mode";

// web の道の名前が、api/ の道の定義と同じことを確かめる。

describe("endpoints", () => {
  it("最新の診断の道が api/ と同じ", () => {
    expect(endpoints.latestDiagnosis).toBe(latestDiagnosisRoute.path);
  });

  it("ネタ帳の道が api/ と同じ", () => {
    expect(endpoints.notebook).toBe(notebookRoute.path);
  });

  it("診断を作る道・質問の道が api/ と同じ", () => {
    expect(endpoints.createDiagnosis).toBe(createDiagnosisRoute.path);
    expect(endpoints.questions).toBe(questionsRoute.path);
  });

  it("ネタ帳に保存する道が api/ と同じ", () => {
    expect(endpoints.saveNotebookPraise).toBe(savePraiseRoute.path);
  });
});

describe("parseApiMode", () => {
  it("api のときだけ api、それ以外（未設定を含む）は mock", () => {
    expect(parseApiMode("api")).toBe("api");
    expect(parseApiMode("mock")).toBe("mock");
    expect(parseApiMode(undefined)).toBe("mock");
    expect(parseApiMode("foo")).toBe("mock");
  });
});
