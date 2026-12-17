import {
  DiagnosisSchema,
  ERROR_CODES,
  ERROR_MESSAGES,
  ERROR_STATUS,
  type ErrorCode,
  ErrorResponseSchema,
} from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import activityExample from "../../shared/examples/some-activity.json";
import { createApp, MAX_BODY_BYTES } from "./app";
import { createBearerAuth, createFakeAccessTokenVerifier } from "./auth";
import { createFakeGithubLoginResolver } from "./auth/github-login";
import { DiagnosisError, type DiagnosisErrorCode } from "./diagnosis/errors";
import { createProductionApp } from "./production";
import type { DiagnosisRunner } from "./routes/diagnosis-runner";
import { createMemoryStore } from "./store";

// どのエラーも { error: { code, message } } で、message は shared/ の決まった文。内部の理由は出ない。

const sample = DiagnosisSchema.parse(activityExample);
const AUTH = { Authorization: "Bearer token-sample" };
const JSON_HEADERS = { ...AUTH, "Content-Type": "application/json" };
const validBody = { githubLogin: "example", interests: ["web"] };

const auth = createBearerAuth(createFakeAccessTokenVerifier({ "token-sample": sample.userId }));
const makeApp = (options: Partial<Parameters<typeof createApp>[0]> = {}) =>
  createApp({ store: createMemoryStore(), auth, ...options });

const post = (app: ReturnType<typeof makeApp>, body: unknown) =>
  app.request("/api/diagnoses", {
    method: "POST",
    headers: JSON_HEADERS,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

/** 状態と code を確かめ、message が決まった文であることも確かめる。返事の本文（文字列）を返す。 */
async function expectError(res: Response, status: number, code: ErrorCode): Promise<string> {
  expect(res.status).toBe(status);
  expect(status).toBe(ERROR_STATUS[code]);
  const text = await res.text();
  const body = ErrorResponseSchema.parse(JSON.parse(text));
  expect(body.error.code).toBe(code);
  expect(body.error.message).toBe(ERROR_MESSAGES[code]);
  return text;
}

const runnerThrowing = (error: Error): DiagnosisRunner => ({
  run: async () => {
    throw error;
  },
});

describe("エラーの返事は、形と決まった文で返る", () => {
  it("401 unauthorized（ログインが無い）", async () => {
    await expectError(await makeApp().request("/api/diagnoses/latest"), 401, "unauthorized");
  });

  it("403 forbidden_login（他人の login）", async () => {
    const app = makeApp({
      runner: runnerThrowing(new Error("ここには来ない")),
      githubLoginResolver: createFakeGithubLoginResolver({ [sample.userId]: "someone-else" }),
    });
    await expectError(await post(app, validBody), 403, "forbidden_login");
  });

  it("404 not_found（診断が無い・他人の診断・知らない道）", async () => {
    const app = makeApp();
    await expectError(
      await app.request("/api/diagnoses/latest", { headers: AUTH }),
      404,
      "not_found",
    );
    const save = await app.request("/api/notebook", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ diagnosisId: "diag_none", praiseIndex: 0 }),
    });
    await expectError(save, 404, "not_found");
    // 知らない道（ログインしていれば 404、/api 以外も同じ形）。
    await expectError(await app.request("/api/unknown", { headers: AUTH }), 404, "not_found");
    await expectError(await app.request("/nothing-here"), 404, "not_found");
  });

  it("知らない /api/* は、ログインが先（ログインが無ければ 401）", async () => {
    await expectError(await makeApp().request("/api/unknown"), 401, "unauthorized");
  });

  it("400 invalid_request（Zod の文を返さない）", async () => {
    const app = makeApp({ runner: runnerThrowing(new Error("ここには来ない")) });
    for (const body of ["{broken", { githubLogin: "", interests: [] }, { interests: [] }]) {
      const text = await expectError(await post(app, body), 400, "invalid_request");
      expect(text).not.toContain("githubLogin");
      expect(text).not.toMatch(/too_small|invalid_type|expected|path/);
    }
  });

  it("400 invalid_answers", async () => {
    const app = makeApp({ runner: runnerThrowing(new Error("ここには来ない")) });
    const res = await post(app, {
      ...validBody,
      answers: [{ questionId: "q_unknown", answerText: "x" }],
    });
    await expectError(res, 400, "invalid_answers");
  });

  it("413 payload_too_large", async () => {
    const big = JSON.stringify({ ...validBody, pad: "x".repeat(MAX_BODY_BYTES) });
    await expectError(await post(makeApp(), big), 413, "payload_too_large");
  });

  it("409・422・429・502 は、DiagnosisError の code の文で返り、内部の理由は出ない", async () => {
    const cases: [DiagnosisErrorCode, 409 | 422 | 429 | 502][] = [
      ["no_evidence", 422],
      ["rate_limited", 429],
      ["rate_limited_hourly", 429],
      ["diagnosis_in_progress", 409],
      ["github_unavailable", 502],
      ["ai_failed", 502],
      ["ai_invalid", 502],
    ];
    for (const [code, status] of cases) {
      const app = makeApp({ runner: runnerThrowing(new DiagnosisError(code)) });
      await expectError(await post(app, validBody), status, code);
    }
  });

  it("500 internal_error（例外の文は出ない）", async () => {
    const app = makeApp({ runner: runnerThrowing(new Error("secret-detail DATABASE_URL=xyz")) });
    const text = await expectError(await post(app, validBody), 500, "internal_error");
    expect(text).not.toContain("secret-detail");
    expect(text).not.toContain("DATABASE_URL");
  });

  it("503 not_implemented（runner が無い）", async () => {
    await expectError(await post(makeApp(), validBody), 503, "not_implemented");
  });

  it("503 misconfigured（環境変数の名前は出ない）", async () => {
    const text = await expectError(
      await createProductionApp({}).request("/api/health"),
      503,
      "misconfigured",
    );
    expect(text).not.toMatch(/ANTHROPIC|GITHUB_TOKEN|SUPABASE|DATABASE_URL|ALLOWED_ORIGIN/);
  });
});

describe("code の一覧", () => {
  it("DiagnosisError の code は、すべて一覧にあり、状態は 409・422・429・502", () => {
    const codes: DiagnosisErrorCode[] = [
      "no_evidence",
      "rate_limited",
      "rate_limited_hourly",
      "diagnosis_in_progress",
      "github_unavailable",
      "ai_failed",
      "ai_invalid",
    ];
    for (const code of codes) {
      expect(ERROR_CODES).toContain(code);
      expect([409, 422, 429, 502]).toContain(new DiagnosisError(code).status);
    }
  });
});
