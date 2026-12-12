import { app } from "@next-commit/api";
import { DiagnosisSchema, NotebookSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import { createApiClient, createFetchers } from "./client";
import { endpoints } from "./endpoints";

// VITE_API_MODE=api のとき web が使う取得の関数を、本物の api/ の app に向けて動かす。
// ネットは使わない。hono/client の fetch を app.request に差し替える。

/** 呼んだ道（パス）を覚えながら、app.request に流す。 */
function createTestApi() {
  const calls: { method: string; path: string }[] = [];
  const api = createApiClient("http://localhost", async (input, init) => {
    const request = new Request(input, init);
    calls.push({ method: request.method, path: new URL(request.url).pathname });
    return app.request(request);
  });
  return { api, calls, fetchers: createFetchers(api) };
}

describe("api のとき web が api/ を型どおりに呼べる", () => {
  it("fetchLatestDiagnosis は DiagnosisSchema を通って返り、道が endpoints と同じ", async () => {
    const { calls, fetchers } = createTestApi();
    const diagnosis = await fetchers.fetchLatestDiagnosis();
    expect(DiagnosisSchema.safeParse(diagnosis).success).toBe(true);
    expect(calls).toEqual([{ method: "GET", path: endpoints.latestDiagnosis }]);
  });

  it("fetchNotebook は NotebookSchema を通って返り、道が endpoints と同じ", async () => {
    const { calls, fetchers } = createTestApi();
    const notebook = await fetchers.fetchNotebook();
    expect(NotebookSchema.safeParse(notebook).success).toBe(true);
    expect(calls).toEqual([{ method: "GET", path: endpoints.notebook }]);
  });

  it("POST /api/diagnoses は 201 で、DiagnosisSchema に通る診断を返す", async () => {
    const { api, calls } = createTestApi();
    const response = await api.api.diagnoses.$post({
      json: { githubLogin: "example-sophomore", interests: ["web"] },
    });
    expect(response.status).toBe(201);
    expect(DiagnosisSchema.safeParse(await response.json()).success).toBe(true);
    expect(calls).toEqual([{ method: "POST", path: "/api/diagnoses" }]);
  });
});
