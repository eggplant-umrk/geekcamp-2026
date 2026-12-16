import Anthropic from "@anthropic-ai/sdk";
import { DiagnosisSchema } from "@next-commit/shared";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import activityExample from "../../shared/examples/some-activity.json";
import { createMemoryUsageLimiter, createPraiseWriter, PRAISE_TOOL_NAME } from "./ai/praise";
import { createApp } from "./app";
import { createBearerAuth, createDebugAuth } from "./auth";
import { createDiagnosisRunner } from "./diagnosis/runner";
import { createFixtureEventSource, FIXTURE_LOGINS } from "./diagnosis/sources";
import { githubResponseToEvidences } from "./evidence/github";
import { FAILURE_REASON_PATTERN, failureLine } from "./failure-log";
import sophomoreFixture from "./fixtures/github-sophomore.json";
import { createProductionActivitySource, createProductionApp } from "./production";
import type { FetchLike } from "./sources/github";
import { createMemoryStore } from "./store";

// 失敗の「理由の種類」が 1 行ログに出ること、秘密や中の文が出ないことを確かめる。
// 本物の Claude・GitHub は呼ばない。

const USER_ID = "11111111-1111-4111-8111-111111111111";
const NOW = "2026-12-12T12:00:00+09:00";
const GITHUB_TOKEN = "ghp_SECRET_TOKEN_FOR_TEST_0123";
const ANTHROPIC_KEY = "sk-ant-SECRET-KEY-FOR-TEST";
const INTEREST = "ひみつの興味ワード";
const INTERNAL = "secret-internal-detail";

const sample = DiagnosisSchema.parse(activityExample);

let claudeReplies: Array<() => Response> = [];
const server = setupServer(
  http.post("https://api.anthropic.com/v1/messages", async () => {
    const next = claudeReplies.shift();
    if (!next) return HttpResponse.json({ error: { message: INTERNAL } }, { status: 500 });
    return next();
  }),
);
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  claudeReplies = [];
});
afterAll(() => server.close());

function toolUse(toolInput: unknown) {
  return () =>
    HttpResponse.json({
      id: "msg_test",
      type: "message",
      role: "assistant",
      model: "claude-sonnet-5-5",
      content: [{ type: "tool_use", id: "toolu_test", name: PRAISE_TOOL_NAME, input: toolInput }],
      stop_reason: "tool_use",
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    });
}

const parse = (line: string | undefined) => JSON.parse(line ?? "null") as Record<string, unknown>;

/** GitHub の偽の fetch。1 回目に利用者の ID、2 回目に repositories の返事を返す。 */
function githubFetchReturning(repositoriesBody: unknown): FetchLike {
  return async (_url, init) => {
    const { query } = JSON.parse(init.body) as { query: string };
    const body = query.includes("UserId") ? { data: { user: { id: "U_x" } } } : repositoriesBody;
    return { ok: true, status: 200, json: async () => body };
  };
}

/** 診断の app を作る。ログの行は lines に入る。 */
function makeApp(options: { client?: Anthropic; githubFetch?: FetchLike; token?: string }) {
  const lines: string[] = [];
  const store = createMemoryStore();
  const client = options.client ?? new Anthropic({ apiKey: ANTHROPIC_KEY, maxRetries: 0 });
  // token を渡さない（キー自体が無い）ときだけ、既定のトークンを使う。
  const token = "token" in options ? options.token : GITHUB_TOKEN;
  const githubFetch = options.githubFetch ?? githubFetchReturning(sophomoreFixture);
  const runner = createDiagnosisRunner({
    activity: createProductionActivitySource({ GITHUB_TOKEN: token }, githubFetch),
    events: createFixtureEventSource({ fetchedAt: NOW }),
    praiseWriter: createPraiseWriter({
      client,
      limiter: createMemoryUsageLimiter({ now: () => new Date("2026-12-12T00:00:00Z") }),
    }),
    store,
    now: () => NOW,
    newId: () => "diag_test_1",
  });
  const app = createApp({
    store,
    runner,
    auth: createDebugAuth(USER_ID),
    requestLog: (line) => lines.push(line),
  });
  return { app, lines };
}

const post = (app: ReturnType<typeof makeApp>["app"]) =>
  app.request("/api/diagnoses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ githubLogin: FIXTURE_LOGINS.sophomore, interests: [INTEREST] }),
  });

/** 失敗の行を 1 行だけ取り出す。要求の行と requestId が同じことも確かめる。 */
function onlyFailure(lines: string[]) {
  const failures = lines.map(parse).filter((entry) => entry.type === "failure");
  expect(failures).toHaveLength(1);
  const failure = failures[0] as Record<string, unknown>;
  const request = lines.map(parse).find((entry) => entry.type === "request");
  expect(failure.requestId).toBe(request?.requestId);
  expect(Object.keys(failure).sort()).toEqual(["area", "reason", "requestId", "type"]);
  expect(FAILURE_REASON_PATTERN.test(String(failure.reason))).toBe(true);
  return failure;
}

function expectNoSecrets(lines: string[]) {
  const text = lines.join("\n");
  for (const secret of [GITHUB_TOKEN, ANTHROPIC_KEY, INTEREST, INTERNAL, USER_ID, "Bearer"]) {
    expect(text).not.toContain(secret);
  }
}

describe("失敗の理由の種類のログ", () => {
  it("Claude が 500 を返すと claude_http_500 が 1 行（中の文・キーは出ない）", async () => {
    claudeReplies = [
      () => HttpResponse.json({ error: { message: INTERNAL } }, { status: 500 }),
      () => HttpResponse.json({ error: { message: INTERNAL } }, { status: 500 }),
    ];
    const { app, lines } = makeApp({});
    const res = await post(app);
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: { code: "ai_failed" } });
    expect(onlyFailure(lines)).toMatchObject({ area: "claude", reason: "claude_http_500" });
    expectNoSecrets(lines);
  });

  it("Claude の時間切れは claude_timeout", async () => {
    const timeout = Object.assign(new Error(INTERNAL), { name: "APIConnectionTimeoutError" });
    const client = {
      messages: {
        create: async () => {
          throw timeout;
        },
      },
    } as unknown as Anthropic;
    const { app, lines } = makeApp({ client });
    expect((await post(app)).status).toBe(502);
    expect(onlyFailure(lines)).toMatchObject({ area: "claude", reason: "claude_timeout" });
    expectNoSecrets(lines);
  });

  it("Claude の答えが 2 回とも確かめに落ちると claude_invalid_output", async () => {
    const bad = toolUse({
      ...sample.ai,
      praises: [{ text: INTEREST, evidenceIds: ["ev_not_exist"] }],
    });
    claudeReplies = [bad, bad];
    const { app, lines } = makeApp({});
    expect((await post(app)).status).toBe(502);
    expect(onlyFailure(lines)).toMatchObject({ reason: "claude_invalid_output" });
    expectNoSecrets(lines);
    expect(lines.join("\n")).not.toContain("ev_not_exist");
  });

  it("GitHub が 401 を返すと github_http_401（トークンは出ない）", async () => {
    const githubFetch: FetchLike = async () => ({
      ok: false,
      status: 401,
      json: async () => ({ message: INTERNAL }),
    });
    const { app, lines } = makeApp({ githubFetch });
    const res = await post(app);
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: { code: "github_unavailable" } });
    expect(onlyFailure(lines)).toMatchObject({ area: "github", reason: "github_http_401" });
    expectNoSecrets(lines);
  });

  it("GitHub の時間切れは github_timeout", async () => {
    const githubFetch: FetchLike = async () => {
      throw Object.assign(new Error(INTERNAL), { name: "TimeoutError" });
    };
    const { app, lines } = makeApp({ githubFetch });
    expect((await post(app)).status).toBe(502);
    expect(onlyFailure(lines)).toMatchObject({ reason: "github_timeout" });
    expectNoSecrets(lines);
  });

  it("GitHub の返事に errors があると github_graphql_errors", async () => {
    const githubFetch: FetchLike = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ errors: [{ message: INTERNAL }] }),
    });
    const { app, lines } = makeApp({ githubFetch });
    expect((await post(app)).status).toBe(502);
    expect(onlyFailure(lines)).toMatchObject({ reason: "github_graphql_errors" });
    expectNoSecrets(lines);
  });

  it("GITHUB_TOKEN が無いと env_missing:GITHUB_TOKEN（名前だけ）", async () => {
    const githubFetch: FetchLike = async () => {
      throw new Error("呼ばれない");
    };
    const { app, lines } = makeApp({ githubFetch, token: undefined });
    expect((await post(app)).status).toBe(502);
    expect(onlyFailure(lines)).toMatchObject({
      area: "config",
      reason: "env_missing:GITHUB_TOKEN",
    });
  });

  it("必要な環境変数が欠けた本番の入り口は、欠けた名前だけを 1 行出す（値は出さない）", async () => {
    const logs: string[] = [];
    const consoleLike = (globalThis as unknown as { console: { log(message: string): void } })
      .console;
    const spy = vi.spyOn(consoleLike, "log").mockImplementation((line) => {
      logs.push(String(line));
    });
    try {
      const app = createProductionApp({
        ANTHROPIC_API_KEY: ANTHROPIC_KEY,
        SUPABASE_URL: "https://example.supabase.test",
        ALLOWED_ORIGIN: "https://app.example.test",
      });
      const res = await app.request("/api/health");
      expect(res.status).toBe(503);
    } finally {
      spy.mockRestore();
    }
    expect(onlyFailure(logs)).toMatchObject({
      area: "config",
      reason: "env_missing:GITHUB_TOKEN,DATABASE_URL",
    });
    expect(logs.join("\n")).not.toContain(ANTHROPIC_KEY);
  });

  it("JWKS を取れなかったことが、同じ requestId で jwks_fetch_failed として出る（401 は今のまま）", async () => {
    const lines: string[] = [];
    const app = createApp({
      store: createMemoryStore(),
      auth: createBearerAuth({
        async verify(_token, hooks) {
          hooks?.onFailure?.("jwks_fetch_failed");
          return null;
        },
      }),
      requestLog: (line) => lines.push(line),
    });
    const res = await app.request("/api/notebook", {
      headers: { Authorization: "Bearer abc.def.ghi" },
    });
    expect(res.status).toBe(401);
    expect(onlyFailure(lines)).toMatchObject({ area: "auth", reason: "jwks_fetch_failed" });
    expect(lines.join("\n")).not.toContain("abc.def.ghi");
  });

  it("根拠が 0 件の 422 は、失敗の行を出さない（理由の種類が無い）", async () => {
    const empty = { data: { user: { login: "x", repositories: { nodes: [] } } } };
    const { app, lines } = makeApp({ githubFetch: githubFetchReturning(empty) });
    const res = await post(app);
    expect(res.status).toBe(422);
    expect(lines.map(parse).filter((entry) => entry.type === "failure")).toHaveLength(0);
  });
});

describe("AI の文の決まり違いの知らせ（notice）", () => {
  it("ほめる点にレベルの話があっても診断は 201 で通り、notice が出る（作り直さない。文の中身は出ない）", async () => {
    const evidenceId = githubResponseToEvidences(sophomoreFixture)[0]?.id ?? "";
    const praiseText = "今のレベルは 3 です。articles も書いています。";
    claudeReplies = [
      toolUse({
        praises: [{ text: praiseText, evidenceIds: [evidenceId] }],
        gaps: [],
        nextActions: [{ title: "次の一歩", detail: "作品を 1 つ公開する。" }],
        recommendedEvents: [],
      }),
    ];
    const { app, lines } = makeApp({});
    const res = await post(app);
    expect(res.status).toBe(201);
    // 作り直しはしない（Claude は 1 回だけ）。
    expect(claudeReplies).toHaveLength(0);
    const notices = lines.map(parse).filter((entry) => entry.type === "notice");
    expect(notices.map((entry) => entry.reason)).toEqual([
      "praise_level_mention",
      "praise_json_key",
    ]);
    for (const notice of notices) {
      expect(notice).toMatchObject({ area: "praise" });
      expect(Object.keys(notice).sort()).toEqual(["area", "reason", "requestId", "type"]);
    }
    expect(lines.map(parse).filter((entry) => entry.type === "failure")).toHaveLength(0);
    expect(lines.join("\n")).not.toContain(praiseText);
    expectNoSecrets(lines);
  });
});

describe("failureLine", () => {
  it("praise_ の種類は、type が notice で area が praise", () => {
    expect(parse(failureLine("req-1", "praise_level_mention"))).toEqual({
      type: "notice",
      requestId: "req-1",
      area: "praise",
      reason: "praise_level_mention",
    });
  });

  it("決まった形はそのまま、area が付く", () => {
    expect(parse(failureLine("req-1", "claude_http_429"))).toEqual({
      type: "failure",
      requestId: "req-1",
      area: "claude",
      reason: "claude_http_429",
    });
  });

  it("決まった形でない文字列（エラーの文・キー）は、中身を出さず unknown にする", () => {
    for (const reason of [INTERNAL, GITHUB_TOKEN, "claude_http_abc", "env_missing:lower case"]) {
      const text = failureLine("req-1", reason);
      expect(parse(text).reason).toBe("unknown");
      expect(text).not.toContain(reason);
    }
  });
});
