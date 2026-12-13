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

describe("公開の道以外は、入力を読む前にログインを確かめる", () => {
  const PUBLIC = new Set(["/api/health", "/api/questions", "/api/openapi.json"]);

  it("ログインしていないと、openapi の全部の道（health・questions・openapi 以外）が 401", async () => {
    const doc = (await (await app.request("/api/openapi.json")).json()) as {
      paths: Record<string, Record<string, unknown>>;
    };
    const targets: Array<[string, string]> = [];
    for (const [path, methods] of Object.entries(doc.paths)) {
      if (PUBLIC.has(path)) continue;
      for (const method of Object.keys(methods)) targets.push([method.toUpperCase(), path]);
    }
    // 少なくとも、診断・ネタ帳の 4 本は対象に入っている。
    expect(targets.length).toBeGreaterThanOrEqual(4);
    for (const [method, path] of targets) {
      const res = await app.request(path, {
        method,
        headers: { "Content-Type": "application/json" },
        // 壊れた body でも、400 より先に 401。
        body: method === "GET" ? undefined : "{broken",
      });
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });

  it("道の定義にない /api/* も、ログインしていなければ 401", async () => {
    await expectUnauthorized(await app.request("/api/not-defined"));
  });

  it("公開の道は、ログインなしで 200", async () => {
    for (const path of PUBLIC) {
      expect((await app.request(path)).status, path).toBe(200);
    }
  });

  it("ログインしていても、body が大きすぎると 413（ログインなしは 413 でなく 401）", async () => {
    const big = JSON.stringify({ githubLogin: "example", interests: [], pad: "x".repeat(20_000) });
    const headers = { "Content-Type": "application/json" };
    await expectUnauthorized(
      await app.request("/api/diagnoses", { method: "POST", headers, body: big }),
    );
    const res = await app.request("/api/diagnoses", {
      method: "POST",
      headers: { ...headers, Authorization: "Bearer token-sample" },
      body: big,
    });
    expect(res.status).toBe(413);
    expect(ErrorResponseSchema.parse(await res.json()).error.code).toBe("payload_too_large");
  });

  it("ログインしていて形が正しい小さな body は、上限に引っかからない（形が違えば 400）", async () => {
    const res = await app.request("/api/diagnoses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer token-sample" },
      body: JSON.stringify({ githubLogin: "-bad", interests: [] }),
    });
    expect(res.status).toBe(400);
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

describe("createBearerAuth の getUser", () => {
  it("userId だけを返す（login はトークンから取らない）", async () => {
    const auth = createBearerAuth(createFakeAccessTokenVerifier({ a: sample.userId }));
    const req = {
      headers: { get: (n: string) => (n === "Authorization" ? "Bearer a" : null) },
    };
    expect(await auth.getUser(req)).toEqual({ userId: sample.userId });
  });
});
