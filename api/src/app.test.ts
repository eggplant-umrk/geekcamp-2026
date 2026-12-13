import {
  DiagnosisSchema,
  ErrorResponseSchema,
  HealthResponseSchema,
  NotebookSchema,
} from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import activityExample from "../../shared/examples/some-activity.json";
import { createApp } from "./app";
import { createBearerAuth, createDebugAuth, createFakeAccessTokenVerifier } from "./auth";
import { DiagnosisError } from "./diagnosis/errors";
import { app } from "./index";
import localApp from "./local";
import type { DiagnosisRunner } from "./routes/diagnosis-runner";
import { createMemoryStore } from "./store";

const otherUser = "33333333-3333-4333-8333-333333333333";
const validBody = { githubLogin: "example", interests: ["web"] };
const post = (
  a: { request: typeof app.request },
  body: unknown,
  headers: Record<string, string> = {},
) =>
  a.request("/api/diagnoses", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("api の 4 つの道", () => {
  it("GET /api/health", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    HealthResponseSchema.parse(await res.json());
  });

  it("GET /api/diagnoses/latest は見本の診断を返す", async () => {
    const res = await app.request("/api/diagnoses/latest");
    expect(res.status).toBe(200);
    DiagnosisSchema.parse(await res.json());
  });

  it("GET /api/notebook は Notebook を返す", async () => {
    const res = await app.request("/api/notebook");
    expect(res.status).toBe(200);
    NotebookSchema.parse(await res.json());
  });

  it("診断が無い利用者の latest は 404、ネタ帳は空", async () => {
    const headers = { "X-Debug-User-Id": otherUser };
    // ヘッダーが効くのは手元用の app だけ。
    const res = await localApp.request("/api/diagnoses/latest", { headers });
    expect(res.status).toBe(404);
    ErrorResponseSchema.parse(await res.json());
    const nb = NotebookSchema.parse(
      await (await localApp.request("/api/notebook", { headers })).json(),
    );
    expect(nb.savedPraises).toEqual([]);
  });

  it("runner が無い POST は 503", async () => {
    // index.ts の app には runner をつないだので、runner なしの app をここで作る。
    const noRunner = createApp({
      store: createMemoryStore(),
      auth: createDebugAuth(DiagnosisSchema.parse(activityExample).userId),
    });
    const res = await post(noRunner, validBody);
    expect(res.status).toBe(503);
    ErrorResponseSchema.parse(await res.json());
  });

  it("入力が壊れた POST は 400", async () => {
    for (const body of [
      "{broken",
      { githubLogin: "", interests: [] },
      { githubLogin: "a", interests: ["1", "2", "3", "4", "5", "6"] },
      { githubLogin: "-leading-hyphen", interests: [] },
      { githubLogin: "has space", interests: [] },
      { githubLogin: "a".repeat(40), interests: [] },
      { githubLogin: "example", interests: ["あ".repeat(51)] },
    ]) {
      const res = await post(app, body);
      expect(res.status).toBe(400);
      ErrorResponseSchema.parse(await res.json());
    }
  });

  it("runner があれば 201 で診断を返し、保存する", async () => {
    const diagnosis = DiagnosisSchema.parse(activityExample);
    const runner: DiagnosisRunner = { run: async () => diagnosis };
    const store = createMemoryStore();
    const a = createApp({ store, runner, auth: createDebugAuth(diagnosis.userId) });
    const res = await post(a, validBody);
    expect(res.status).toBe(201);
    DiagnosisSchema.parse(await res.json());
    expect((await store.getLatest(diagnosis.userId))?.id).toBe(diagnosis.id);
  });

  it("POST で、書き手がない根拠 ID を返すと 502 ai_invalid（保存されない）", async () => {
    const diagnosis = DiagnosisSchema.parse(activityExample);
    const runner: DiagnosisRunner = {
      run: async () => {
        throw new DiagnosisError("ai_invalid");
      },
    };
    const store = createMemoryStore();
    const a = createApp({ store, runner, auth: createDebugAuth(diagnosis.userId) });
    const res = await post(a, validBody);
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: { code: "ai_invalid" } });
    expect(await store.getLatest(diagnosis.userId)).toBeNull();
  });

  it("GET /api/openapi.json が文書を返す", async () => {
    const res = await app.request("/api/openapi.json");
    expect(res.status).toBe(200);
    const doc = (await res.json()) as { paths: Record<string, unknown> };
    expect(Object.keys(doc.paths)).toContain("/api/diagnoses/latest");
  });

  it("GET /api/doc は、ログイン無しで openapi.json と同じ文書を返し、全部の道がある", async () => {
    const bearerApp = createApp({
      store: createMemoryStore(),
      auth: createBearerAuth(createFakeAccessTokenVerifier({})),
    });
    const res = await bearerApp.request("/api/doc");
    expect(res.status).toBe(200);
    const doc = (await res.json()) as { paths: Record<string, Record<string, unknown>> };
    const same = await (await bearerApp.request("/api/openapi.json")).json();
    expect(doc).toEqual(same);
    expect(Object.keys(doc.paths).sort()).toEqual([
      "/api/diagnoses",
      "/api/diagnoses/latest",
      "/api/health",
      "/api/notebook",
      "/api/questions",
    ]);
    expect(Object.keys(doc.paths["/api/notebook"] ?? {}).sort()).toEqual(["get", "post"]);
  });

  it("ほかの道は、今までどおりログインが先（/api/doc だけが公開）", async () => {
    const bearerApp = createApp({
      store: createMemoryStore(),
      auth: createBearerAuth(createFakeAccessTokenVerifier({})),
    });
    for (const path of ["/api/doc/", "/api/docs", "/api/notebook", "/api/diagnoses/latest"]) {
      const res = await bearerApp.request(path);
      expect(res.status).toBe(401);
      expect(ErrorResponseSchema.parse(await res.json()).error.code).toBe("unauthorized");
    }
  });
});
