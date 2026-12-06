import { HttpResponse, http } from "msw";
import { endpoints } from "../api/endpoints";
import diagnosis from "./diagnosis.json" with { type: "json" };
import notebook from "./notebook.json" with { type: "json" };

// 開発中に、本物の api/ の代わりに見本を返す。
// 見本が shared の Zod に通ることは、mocks.test.ts が確かめる。

export const handlers = [
  http.get(`*${endpoints.latestDiagnosis}`, () => HttpResponse.json(diagnosis)),
  http.get(`*${endpoints.notebook}`, () => HttpResponse.json(notebook)),
];
