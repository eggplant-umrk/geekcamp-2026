import {
  DiagnosisSchema,
  ERROR_MESSAGES,
  QuestionListSchema,
  SavedPraiseSchema,
} from "@next-commit/shared";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { ApiError, createApiClient, createFetchers } from "../api/client";
import { endpoints } from "../api/endpoints";
import { handlers } from "./handlers";
import questions from "./questions.json" with { type: "json" };

// VITE_API_MODE=mock のとき web が使う取得の関数を、MSW の見本に向けて動かす（ネットは使わない）。

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const fetchers = createFetchers(createApiClient("http://localhost"));

describe("mock のとき、3 つの関数が shared の形の見本を返す", () => {
  it("質問の見本（questions.json）が QuestionListSchema に通る", () => {
    expect(QuestionListSchema.safeParse(questions).success).toBe(true);
  });

  it("fetchQuestions", async () => {
    const list = await fetchers.fetchQuestions();
    expect(QuestionListSchema.safeParse(list).success).toBe(true);
  });

  it("createDiagnosis（201）", async () => {
    const diagnosis = await fetchers.createDiagnosis({ githubLogin: "example", interests: [] });
    expect(DiagnosisSchema.safeParse(diagnosis).success).toBe(true);
  });

  it("savePraise（201）", async () => {
    const saved = await fetchers.savePraise({ diagnosisId: "dg_example_active_2", praiseIndex: 0 });
    expect(SavedPraiseSchema.safeParse(saved).success).toBe(true);
  });

  it("savePraise は 200 の返事も成功として読む", async () => {
    const saved = await fetchers.savePraise({ diagnosisId: "dg_example_active_2", praiseIndex: 0 });
    server.use(http.post(`*${endpoints.saveNotebookPraise}`, () => HttpResponse.json(saved)));
    await expect(
      fetchers.savePraise({ diagnosisId: "dg_example_active_2", praiseIndex: 0 }),
    ).resolves.toEqual(saved);
  });

  it("エラーの返事では、shared の文の ApiError になる", async () => {
    server.use(
      http.post(`*${endpoints.createDiagnosis}`, () =>
        HttpResponse.json(
          { error: { code: "unauthorized", message: ERROR_MESSAGES.unauthorized } },
          { status: 401 },
        ),
      ),
    );
    const error = await fetchers
      .createDiagnosis({ githubLogin: "example", interests: [] })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe(ERROR_MESSAGES.unauthorized);
  });
});
