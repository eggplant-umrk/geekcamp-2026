import { ERROR_MESSAGES } from "@next-commit/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeAccessTokenVerifier } from "./auth";
import { createFakeGithubLoginResolver } from "./auth/github-login";
import type { Db } from "./db/client";
import { EDGE_PATH, edgeEnv, handleEdgeRequest } from "./edge";
import type { ProductionEnv } from "./production";

// 予備の診断の口（Supabase Edge Functions）の入口。Deno ではなく node で、同じ関数を確かめる。
// 値はテスト用の作り物。外には出ない（接続も呼び出しもしない）。

const ORIGIN = "https://app.example.test";
const env: ProductionEnv = {
  ANTHROPIC_API_KEY: "test-anthropic",
  GITHUB_TOKEN: "test-github",
  SUPABASE_URL: "https://example.supabase.test",
  DATABASE_URL: "postgres://user:pass@localhost:1/db",
  ALLOWED_ORIGIN: ORIGIN,
};
const USER_ID = "11111111-1111-4111-8111-111111111111";
const BASE = "https://project.supabase.test/nobishiro-fallback";

// 呼ばれたら落ちる DB。ここで試す道は、どれも DB に触れずに終わる。
const untouchableDb = new Proxy(
  {},
  {
    get() {
      throw new Error("DB に触れてはいけない");
    },
  },
) as unknown as Db;

const overrides = {
  db: untouchableDb,
  verifier: createFakeAccessTokenVerifier({ "token-a": USER_ID }),
  githubLoginResolver: createFakeGithubLoginResolver({ [USER_ID]: "octocat" }),
};

const postDiagnosis = (path: string, init: RequestInit = {}) =>
  handleEdgeRequest(
    new Request(`${BASE}${path}`, {
      method: "POST",
      headers: {
        Authorization: "Bearer token-a",
        "Content-Type": "application/json",
        Origin: ORIGIN,
      },
      body: JSON.stringify({ githubLogin: "someone-else", interests: [] }),
      ...init,
    }),
    env,
    overrides,
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe("予備の口の環境変数", () => {
  it("DATABASE_URL があればそれを、無ければ Supabase が入れる SUPABASE_DB_URL を使う", () => {
    const values: Record<string, string> = {
      ANTHROPIC_API_KEY: "a",
      GITHUB_TOKEN: "g",
      SUPABASE_URL: "https://s.test",
      SUPABASE_DB_URL: "postgres://db",
      ALLOWED_ORIGIN: ORIGIN,
    };
    expect(edgeEnv((name) => values[name])).toEqual({
      ANTHROPIC_API_KEY: "a",
      GITHUB_TOKEN: "g",
      SUPABASE_URL: "https://s.test",
      DATABASE_URL: "postgres://db",
      ALLOWED_ORIGIN: ORIGIN,
    });
    expect(
      edgeEnv((name) => ({ ...values, DATABASE_URL: "postgres://pooler" })[name]).DATABASE_URL,
    ).toBe("postgres://pooler");
  });
});

describe("予備の口が受ける道", () => {
  it("受けるのは /<関数名>/api/diagnoses だけ。ほかの道は 404（DB にも触れない）", async () => {
    for (const path of ["/api/health", "/api/questions", "/api/diagnoses/latest", "/"]) {
      const res = await handleEdgeRequest(new Request(`${BASE}${path}`), env, overrides);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({
        error: { code: "not_found", message: ERROR_MESSAGES.not_found },
      });
    }
  });

  it("関数の名前の付いた道を api の道に直して、本番と同じ確かめを通す（他人の login は 403）", async () => {
    const res = await postDiagnosis(EDGE_PATH);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: "forbidden_login" } });
  });

  it("?requestId= もそのまま渡す（形が違えば 400）", async () => {
    const res = await postDiagnosis(`${EDGE_PATH}?requestId=bad%20id!`);
    expect(res.status).toBe(400);
  });

  it("ログインが無ければ 401（Cloudflare と同じ）", async () => {
    const res = await postDiagnosis(EDGE_PATH, {
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
    });
    expect(res.status).toBe(401);
  });

  it("環境変数が欠けていれば 503 misconfigured（値も名前も出さない）", async () => {
    const res = await handleEdgeRequest(
      new Request(`${BASE}${EDGE_PATH}`, { method: "POST" }),
      { ...env, ANTHROPIC_API_KEY: undefined },
      overrides,
    );
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("ANTHROPIC");
  });
});

describe("予備の口の CORS", () => {
  const preflight = (origin: string) =>
    handleEdgeRequest(
      new Request(`${BASE}${EDGE_PATH}`, {
        method: "OPTIONS",
        headers: {
          Origin: origin,
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "authorization, content-type",
        },
      }),
      env,
      overrides,
    );

  it("本番の画面の Origin だけを許す", async () => {
    const allowed = await preflight(ORIGIN);
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    const other = await preflight("https://evil.example.test");
    expect(other.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

describe("どちらで答えたかをログに残す", () => {
  it("1 行のログに servedBy: supabase が付く", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line: string) => {
      lines.push(line);
    });
    await postDiagnosis(EDGE_PATH);
    const request = lines.map((line) => JSON.parse(line)).find((line) => line.type === "request");
    expect(request).toMatchObject({ path: EDGE_PATH, status: 403, servedBy: "supabase" });
  });
});
