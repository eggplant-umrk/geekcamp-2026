import { HttpResponse, http } from "msw";
import { endpoints } from "../api/endpoints";
import diagnosis from "./diagnosis.json" with { type: "json" };
import notebook from "./notebook.json" with { type: "json" };
import questions from "./questions.json" with { type: "json" };

// 開発中に、本物の api/ の代わりに見本を返す。
// 見本が shared の Zod に通ることは、mocks.test.ts が確かめる。
// 入力は見ない（見本を返すだけ）。形の確かめは api/ の担当。

export const handlers = [
  http.get(`*${endpoints.latestDiagnosis}`, () => HttpResponse.json(diagnosis)),
  http.get(`*${endpoints.notebook}`, () => HttpResponse.json(notebook)),
  http.get(`*${endpoints.questions}`, () => HttpResponse.json(questions)),
  // 診断を作る：見本の診断を 201 で返す。
  http.post(`*${endpoints.createDiagnosis}`, () => HttpResponse.json(diagnosis, { status: 201 })),
  // ネタ帳に保存：見本のネタ帳の 1 つ目を 201 で返す。
  http.post(`*${endpoints.saveNotebookPraise}`, () =>
    HttpResponse.json(notebook.savedPraises[0], { status: 201 }),
  ),
];
