import { describe, expect, it } from "vitest";
import {
  createDiagnosisRoute,
  latestDiagnosisRoute,
  notebookRoute,
  questionsRoute,
  savePraiseRoute,
} from "../../../api/src/routes/routes";
import { endpoints } from "./endpoints";
import { parseApiMode, resolveApiMode } from "./mode";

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

describe("resolveApiMode（本物の build でも ?demo= なら見本）", () => {
  it("api の build でも、?demo= があれば demo（発表の見本が動く）", () => {
    for (const search of [
      "?demo=freshman",
      "?demo=freshman&step=0",
      "?demo=freshman&step=3",
      "?demo=sophomore",
      "?step=1&demo=sophomore",
    ]) {
      expect(resolveApiMode("api", search)).toBe("demo");
    }
  });

  it("api の build で ?demo= が無ければ api のまま（本物）", () => {
    for (const search of ["", "?", "?step=1", "?code=abc", "?demonstration=1"]) {
      expect(resolveApiMode("api", search)).toBe("api");
    }
  });

  it("mock と demo の build は、?～ にかかわらず今までどおり", () => {
    expect(resolveApiMode("mock", "?demo=freshman")).toBe("mock");
    expect(resolveApiMode("mock", "")).toBe("mock");
    expect(resolveApiMode("demo", "")).toBe("demo");
    expect(resolveApiMode("demo", "?demo=sophomore")).toBe("demo");
  });
});
