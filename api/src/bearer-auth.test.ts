import { DiagnosisSchema, ErrorResponseSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import activityExample from "../../shared/examples/some-activity.json";
import { createApp } from "./app";
import { createBearerAuth, createFakeAccessTokenVerifier } from "./auth";
import { app as productionApp } from "./index";
import { createMemoryStore } from "./store";

const sample = DiagnosisSchema.parse(activityExample);
const otherUser = "33333333-3333-4333-8333-333333333333";

const verifier = createFakeAccessTokenVerifier({ "token-sample": sample.userId });
const app = createApp({
  store: createMemoryStore({ diagnoses: [sample], notebooks: [] }),
  auth: createBearerAuth(verifier),
});

const expectUnauthorized = async (res: Response) => {
  expect(res.status).toBe(401);
  expect(ErrorResponseSchema.parse(await res.json()).error.code).toBe("unauthorized");
};

describe("createBearerAuth", () => {
  it("正しいトークンで、その利用者の結果が返る", async () => {
    const res = await app.request("/api/diagnoses/latest", {
      headers: { Authorization: "Bearer token-sample" },
    });
    expect(res.status).toBe(200);
    expect(DiagnosisSchema.parse(await res.json()).userId).toBe(sample.userId);
  });

  it("ヘッダーが無いと 401 unauthorized", async () => {
    await expectUnauthorized(await app.request("/api/diagnoses/latest"));
  });

  it("Bearer でない形は 401 unauthorized", async () => {
    for (const value of ["token-sample", "Basic token-sample", "Bearer", "Bearer a b"]) {
      await expectUnauthorized(
        await app.request("/api/diagnoses/latest", { headers: { Authorization: value } }),
      );
    }
  });

  it("知らないトークンは 401 unauthorized", async () => {
    await expectUnauthorized(
      await app.request("/api/diagnoses/latest", {
        headers: { Authorization: "Bearer unknown" },
      }),
    );
    await expectUnauthorized(
      await app.request("/api/notebook", { headers: { Authorization: "Bearer toString" } }),
    );
  });

  it("X-Debug-User-Id を付けても効かない（ヘッダーだけでは 401、トークンがあればトークンの利用者）", async () => {
    await expectUnauthorized(
      await app.request("/api/diagnoses/latest", {
        headers: { "X-Debug-User-Id": otherUser },
      }),
    );
    const res = await app.request("/api/diagnoses/latest", {
      headers: { Authorization: "Bearer token-sample", "X-Debug-User-Id": otherUser },
    });
    expect(res.status).toBe(200);
    expect(DiagnosisSchema.parse(await res.json()).userId).toBe(sample.userId);
  });
});

describe("本番の入り口", () => {
  it("今までどおり X-Debug-User-Id を無視し、Authorization も要らない", async () => {
    const res = await productionApp.request("/api/diagnoses/latest", {
      headers: { "X-Debug-User-Id": otherUser },
    });
    expect(res.status).toBe(200);
    expect(DiagnosisSchema.parse(await res.json()).userId).toBe(sample.userId);
  });
});

describe("createBearerAuth の githubLogin", () => {
  it("確かめが返した githubLogin を、getUser がそのまま返す", async () => {
    const auth = createBearerAuth(
      createFakeAccessTokenVerifier({
        a: { userId: sample.userId, githubLogin: "octocat" },
        b: sample.userId,
      }),
    );
    const req = (token: string) => ({
      headers: { get: (n: string) => (n === "Authorization" ? `Bearer ${token}` : null) },
    });
    expect(await auth.getUser(req("a"))).toEqual({ userId: sample.userId, githubLogin: "octocat" });
    expect(await auth.getUser(req("b"))).toEqual({ userId: sample.userId });
  });
});
