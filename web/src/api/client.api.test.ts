import { app } from "@next-commit/api";
import {
  DiagnosisSchema,
  ERROR_MESSAGES,
  NotebookSchema,
  QuestionListSchema,
  SavedPraiseSchema,
} from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import {
  type AccessTokenProvider,
  ApiError,
  COMMUNICATION_FAILED_MESSAGE,
  createApiClient,
  createFetchers,
} from "./client";
import { endpoints } from "./endpoints";

// VITE_API_MODE=api のとき web が使う取得の関数を、本物の api/ の app に向けて動かす。
// ネットは使わない。hono/client の fetch を app.request に差し替える。

/** 呼んだ道（パス）を覚えながら、app.request に流す。 */
function createTestApi(getAccessToken?: AccessTokenProvider) {
  const calls: { method: string; path: string; authorization: string | null }[] = [];
  const api = createApiClient("http://localhost", async (input, init) => {
    const request = new Request(input, init);
    calls.push({
      method: request.method,
      path: new URL(request.url).pathname,
      authorization: request.headers.get("Authorization"),
    });
    return app.request(request);
  });
  return { api, calls, fetchers: createFetchers(api, getAccessToken) };
}

describe("api のとき web が api/ を型どおりに呼べる", () => {
  it("fetchLatestDiagnosis は DiagnosisSchema を通って返り、道が endpoints と同じ", async () => {
    const { calls, fetchers } = createTestApi();
    const diagnosis = await fetchers.fetchLatestDiagnosis();
    expect(DiagnosisSchema.safeParse(diagnosis).success).toBe(true);
    expect(calls).toEqual([
      { method: "GET", path: endpoints.latestDiagnosis, authorization: null },
    ]);
  });

  it("fetchNotebook は NotebookSchema を通って返り、道が endpoints と同じ", async () => {
    const { calls, fetchers } = createTestApi();
    const notebook = await fetchers.fetchNotebook();
    expect(NotebookSchema.safeParse(notebook).success).toBe(true);
    expect(calls).toEqual([{ method: "GET", path: endpoints.notebook, authorization: null }]);
  });

  it("POST /api/diagnoses は 201 で、DiagnosisSchema に通る診断を返す", async () => {
    const { api, calls } = createTestApi();
    const response = await api.api.diagnoses.$post({
      json: { githubLogin: "example-sophomore", interests: ["web"] },
      query: {},
    });
    expect(response.status).toBe(201);
    expect(DiagnosisSchema.safeParse(await response.json()).success).toBe(true);
    expect(calls).toEqual([{ method: "POST", path: "/api/diagnoses", authorization: null }]);
  });

  it("fetchQuestions は QuestionListSchema を通って返る（ログイン不要）", async () => {
    const { calls, fetchers } = createTestApi();
    const list = await fetchers.fetchQuestions();
    expect(QuestionListSchema.safeParse(list).success).toBe(true);
    expect(list.questions.length).toBeGreaterThan(0);
    expect(calls).toEqual([{ method: "GET", path: endpoints.questions, authorization: null }]);
  });
});

describe("ログインのトークン", () => {
  it("渡した関数のトークンが Authorization: Bearer で付く", async () => {
    const { calls, fetchers } = createTestApi(async () => "test-token");
    await fetchers.fetchNotebook();
    expect(calls[0]?.authorization).toBe("Bearer test-token");
  });

  it("api/ の見本の app は、トークンが無くても 401 にならない（固定の利用者）", async () => {
    const { fetchers } = createTestApi(() => null);
    await expect(fetchers.fetchNotebook()).resolves.toBeDefined();
  });
});

describe("診断を作る・ネタ帳に保存する", () => {
  it("createDiagnosis は DiagnosisSchema の診断を返し、POST /api/diagnoses を呼ぶ", async () => {
    const { calls, fetchers } = createTestApi(() => "t");
    const diagnosis = await fetchers.createDiagnosis({
      githubLogin: "example-sophomore",
      interests: ["web"],
    });
    expect(DiagnosisSchema.safeParse(diagnosis).success).toBe(true);
    expect(calls).toEqual([
      { method: "POST", path: endpoints.createDiagnosis, authorization: "Bearer t" },
    ]);
  });

  it("savePraise は SavedPraiseSchema を返す。同じ点をもう一度保存（200）しても成功", async () => {
    const { fetchers } = createTestApi();
    const diagnosis = await fetchers.fetchLatestDiagnosis();
    const request = { diagnosisId: diagnosis.id, praiseIndex: 0 };
    const first = await fetchers.savePraise(request);
    const second = await fetchers.savePraise(request);
    expect(SavedPraiseSchema.safeParse(first).success).toBe(true);
    expect(second.id).toBe(first.id);
  });

  it("入力が正しくないと、shared の文の ApiError になる（400 invalid_request）", async () => {
    const { fetchers } = createTestApi();
    const error = await fetchers
      .createDiagnosis({ githubLogin: "bad login!", interests: [] })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).message).toBe(ERROR_MESSAGES.invalid_request);
  });

  it("存在しないほめた点は、shared の文の ApiError（404 not_found）", async () => {
    const { fetchers } = createTestApi();
    const error = await fetchers
      .savePraise({ diagnosisId: "dg_none", praiseIndex: 0 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe(ERROR_MESSAGES.not_found);
  });

  it("エラーの返事（401・429）の message が shared の文になる", async () => {
    for (const code of ["unauthorized", "rate_limited", "rate_limited_hourly"] as const) {
      const status = code === "unauthorized" ? 401 : 429;
      const api = createApiClient(
        "http://localhost",
        async () =>
          new Response(JSON.stringify({ error: { code, message: ERROR_MESSAGES[code] } }), {
            status,
            headers: { "Content-Type": "application/json" },
          }),
      );
      const error = await createFetchers(api)
        .createDiagnosis({ githubLogin: "a", interests: [] })
        .catch((e: unknown) => e);
      expect((error as ApiError).message).toBe(ERROR_MESSAGES[code]);
      expect((error as ApiError).status).toBe(status);
    }
  });
});

describe("エラーの返事を読む", () => {
  /** 決まった返事を返す fetch で、取得の関数を作る。 */
  const fetchersReturning = (make: () => Response) =>
    createFetchers(createApiClient("http://localhost", async () => make()));

  it("shared の形のエラーなら、message を持つ ApiError を投げる", async () => {
    const fetchers = fetchersReturning(
      () =>
        new Response(
          JSON.stringify({ error: { code: "unauthorized", message: ERROR_MESSAGES.unauthorized } }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
    );
    const error = await fetchers.fetchLatestDiagnosis().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe("ログインしてください。");
    expect((error as ApiError).status).toBe(401);
    expect((error as ApiError).code).toBe("unauthorized");
  });

  it("本物の api/ の知らない道の 404 も、決まった文で読める", async () => {
    // 道の宣言に無い URL へ流して、api/ が返す 404 の読み方を確かめる。
    const api = createApiClient("http://localhost", async () => app.request("/api/unknown"));
    const error = await createFetchers(api)
      .fetchNotebook()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe(ERROR_MESSAGES.not_found);
    expect((error as ApiError).code).toBe("not_found");
  });

  it("形が違う・JSON でない返事は「通信に失敗しました。」", async () => {
    for (const make of [
      () => new Response("<html>Bad Gateway</html>", { status: 502 }),
      () => new Response(JSON.stringify({ error: "文字列だけ" }), { status: 500 }),
      () =>
        new Response(JSON.stringify({ error: { code: "no_such_code", message: "あ" } }), {
          status: 500,
        }),
      () => new Response("", { status: 404 }),
    ]) {
      const error = await fetchersReturning(make)
        .fetchNotebook()
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).message).toBe(COMMUNICATION_FAILED_MESSAGE);
      expect((error as ApiError).code).toBeUndefined();
    }
  });
});
