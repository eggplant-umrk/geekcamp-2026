import { DiagnosisSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import activityExample from "../../shared/examples/some-activity.json";
import { createApp } from "./app";
import { createBearerAuth, createFakeAccessTokenVerifier } from "./auth";
import { createProductionApp } from "./production";
import { loggedPath, runLoggedScheduled, UNKNOWN_PATH_MAX_LENGTH } from "./request-log";
import { createMemoryStore } from "./store";

const sample = DiagnosisSchema.parse(activityExample);
const SECRET_TOKEN = "token-secret-value-123";

function makeApp() {
  const lines: string[] = [];
  const app = createApp({
    store: createMemoryStore({ diagnoses: [sample], notebooks: [] }),
    auth: createBearerAuth(createFakeAccessTokenVerifier({ [SECRET_TOKEN]: sample.userId })),
    allowedOrigins: ["https://app.example.test"],
    requestLog: (line) => lines.push(line),
  });
  return { app, lines };
}

const parse = (line: string | undefined) => JSON.parse(line ?? "null") as Record<string, unknown>;

describe("要求ごとのログ", () => {
  it("1 回の要求で 1 行出て、残すべき欄だけがある", async () => {
    const { app, lines } = makeApp();
    const res = await app.request("/api/diagnoses/latest", {
      headers: { Authorization: `Bearer ${SECRET_TOKEN}`, "User-Agent": "ua-secret" },
    });
    expect(res.status).toBe(200);
    expect(lines).toHaveLength(1);
    const entry = parse(lines[0]);
    expect(Object.keys(entry).sort()).toEqual(
      ["durationMs", "method", "path", "requestId", "status", "type"].sort(),
    );
    expect(entry).toMatchObject({
      type: "request",
      method: "GET",
      path: "/api/diagnoses/latest",
      status: 200,
    });
    expect(typeof entry.durationMs).toBe("number");
  });

  it("Authorization の値・body・クエリ・login・userId・User-Agent は出ない", async () => {
    const { app, lines } = makeApp();
    await app.request("/api/diagnoses?token=query-secret&login=query-login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${SECRET_TOKEN}`,
        "User-Agent": "ua-secret",
        Cookie: "session=cookie-secret",
      },
      body: JSON.stringify({ githubLogin: "body-login-secret", interests: [] }),
    });
    expect(lines).toHaveLength(1);
    const text = lines.join("\n");
    for (const secret of [
      SECRET_TOKEN,
      "query-secret",
      "query-login",
      "body-login-secret",
      "ua-secret",
      "cookie-secret",
      sample.userId,
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(parse(lines[0]).path).toBe("/api/diagnoses");
  });

  it("エラーのとき、shared の error code が出る（文は出ない）", async () => {
    const { app, lines } = makeApp();
    const res = await app.request("/api/notebook");
    expect(res.status).toBe(401);
    const entry = parse(lines[0]);
    expect(entry).toMatchObject({ status: 401, errorCode: "unauthorized" });
    expect(lines[0]).not.toContain("ログイン");
  });

  it("知らない道の 404 も 1 行で、長い道は切って残す", async () => {
    const { app, lines } = makeApp();
    const long = `/api/diagnoses/${"x".repeat(200)}`;
    const res = await app.request(long, { headers: { Authorization: `Bearer ${SECRET_TOKEN}` } });
    expect(res.status).toBe(404);
    const entry = parse(lines[0]);
    expect(entry.errorCode).toBe("not_found");
    expect(String(entry.path).length).toBeLessThanOrEqual(UNKNOWN_PATH_MAX_LENGTH);
  });

  it("X-Request-Id が付き、ログの requestId と同じ。cf-ray があればそれを使う", async () => {
    const { app, lines } = makeApp();
    const res = await app.request("/api/health");
    const id = res.headers.get("X-Request-Id");
    expect(id).toBeTruthy();
    expect(parse(lines[0]).requestId).toBe(id);

    const ray = await app.request("/api/health", { headers: { "cf-ray": "8a1b2c3d4e5f-NRT" } });
    expect(ray.headers.get("X-Request-Id")).toBe("8a1b2c3d4e5f-NRT");
    expect(parse(lines[1]).requestId).toBe("8a1b2c3d4e5f-NRT");

    // 変な形の cf-ray は使わず、自分で作る。
    const bad = await app.request("/api/health", { headers: { "cf-ray": 'a"b{c' } });
    expect(bad.headers.get("X-Request-Id")).not.toBe('a"b{c');
  });

  it("OPTIONS（プリフライト）も 1 行出る", async () => {
    const { app, lines } = makeApp();
    const res = await app.request("/api/diagnoses", {
      method: "OPTIONS",
      headers: { Origin: "https://app.example.test", "Access-Control-Request-Method": "POST" },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("X-Request-Id")).toBeTruthy();
    expect(parse(lines[0])).toMatchObject({ method: "OPTIONS", status: 204 });
  });

  it("requestLog を渡さなければ、ログも X-Request-Id も出ない", async () => {
    const app = createApp({
      store: createMemoryStore(),
      auth: createBearerAuth(createFakeAccessTokenVerifier({})),
    });
    const res = await app.request("/api/health");
    expect(res.headers.get("X-Request-Id")).toBeNull();
  });

  it("本番の設定が欠けた 503 も 1 行出る", async () => {
    const logs: string[] = [];
    const consoleLike = (globalThis as unknown as { console: { log: (line: unknown) => void } })
      .console;
    const original = consoleLike.log;
    consoleLike.log = (line: unknown) => logs.push(String(line));
    try {
      const res = await createProductionApp({}).request("/api/health");
      expect(res.status).toBe(503);
    } finally {
      consoleLike.log = original;
    }
    // 要求の行が 1 行と、欠けた設定の理由の行（type: failure）が 1 行出る。
    const lines = logs.map(parse);
    const requestLines = lines.filter((line) => line.type === "request");
    const failureLines = lines.filter((line) => line.type === "failure");
    expect(lines).toHaveLength(2);
    expect(requestLines).toHaveLength(1);
    expect(requestLines[0]).toMatchObject({ status: 503, errorCode: "misconfigured" });
    expect(failureLines).toHaveLength(1);
    expect(failureLines[0]?.requestId).toBe(requestLines[0]?.requestId);
    expect(String(failureLines[0]?.reason)).toMatch(/^env_missing:/);
  });
});

describe("loggedPath", () => {
  it("クエリ・ハッシュを捨て、登録した道はそのまま、知らない道は切る", () => {
    expect(loggedPath("https://x.test/api/notebook?a=1#h")).toBe("/api/notebook");
    expect(loggedPath("https://x.test")).toBe("/");
    expect(loggedPath(`https://x.test/${"a".repeat(100)}`)).toHaveLength(UNKNOWN_PATH_MAX_LENGTH);
  });
});

describe("scheduled のログ", () => {
  it("種類・かかった時間・結果の数・status を 1 行で出し、結果をそのまま返す", async () => {
    const lines: string[] = [];
    let t = 1000;
    const result = await runLoggedScheduled(
      "connpass_ingest",
      async () => {
        t += 250;
        return { status: "done", requests: 3, saved: 7, failed: 1 };
      },
      { sink: (line) => lines.push(line), now: () => t },
    );
    expect(result.saved).toBe(7);
    expect(lines).toHaveLength(1);
    expect(parse(lines[0])).toEqual({
      type: "scheduled",
      kind: "connpass_ingest",
      durationMs: 250,
      status: "done",
      requests: 3,
      saved: 7,
      failed: 1,
    });
  });

  it("失敗したときは status: error だけ出し（中身は出さない）、例外は投げ直す", async () => {
    const lines: string[] = [];
    await expect(
      runLoggedScheduled(
        "connpass_ingest",
        async () => {
          throw new Error("secret-detail postgres://user:pass@host/db");
        },
        { sink: (line) => lines.push(line) },
      ),
    ).rejects.toThrow();
    expect(parse(lines[0])).toMatchObject({ type: "scheduled", status: "error" });
    expect(lines[0]).not.toContain("secret-detail");
  });
});
