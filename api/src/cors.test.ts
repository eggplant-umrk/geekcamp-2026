import { DiagnosisSchema, ERROR_MESSAGES } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import activityExample from "../../shared/examples/some-activity.json";
import { createApp } from "./app";
import { createBearerAuth, createFakeAccessTokenVerifier } from "./auth";
import { LOCAL_ALLOWED_ORIGINS, parseAllowedOrigins } from "./cors";
import localApp from "./local";
import { createProductionApp } from "./production";
import { createMemoryStore } from "./store";

const sample = DiagnosisSchema.parse(activityExample);
const ALLOWED = "https://app.example.test";
const OTHER = "https://evil.example.test";
const ACAO = "Access-Control-Allow-Origin";

const app = createApp({
  store: createMemoryStore({ diagnoses: [sample], notebooks: [] }),
  auth: createBearerAuth(createFakeAccessTokenVerifier({ "token-sample": sample.userId })),
  allowedOrigins: [ALLOWED],
});
const auth = { Authorization: "Bearer token-sample" };

describe("parseAllowedOrigins", () => {
  it("空白と末尾の / を整え、複数も読み、空と * は捨てる", () => {
    expect(parseAllowedOrigins(" https://a.test/ , https://b.test//,, * ")).toEqual([
      "https://a.test",
      "https://b.test",
    ]);
    expect(parseAllowedOrigins(undefined)).toEqual([]);
    // 文字列 null（file:// などの不透明な Origin）は許さない。
    expect(parseAllowedOrigins("null, https://a.test")).toEqual(["https://a.test"]);
    expect(parseAllowedOrigins("null")).toEqual([]);
    expect(parseAllowedOrigins("*")).toEqual([]);
  });
});

describe("CORS", () => {
  it("許した Origin には見出しが付く（credentials は付けない）", async () => {
    const res = await app.request("/api/diagnoses/latest", {
      headers: { ...auth, Origin: ALLOWED },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get(ACAO)).toBe(ALLOWED);
    expect(res.headers.get("Access-Control-Allow-Credentials")).toBeNull();
  });

  it("エラー（401）の返事にも、許した Origin なら見出しが付く", async () => {
    const res = await app.request("/api/notebook", { headers: { Origin: ALLOWED } });
    expect(res.status).toBe(401);
    expect(res.headers.get(ACAO)).toBe(ALLOWED);
  });

  it("許していない Origin・Origin なしには見出しが付かない（* にもならない）", async () => {
    for (const headers of [{ ...auth, Origin: OTHER }, { ...auth }]) {
      const res = await app.request("/api/diagnoses/latest", { headers });
      expect(res.headers.get(ACAO)).toBeNull();
    }
  });

  it("プリフライトは、ログインなしでも 401 にならず 204 と見出しが付く", async () => {
    const res = await app.request("/api/diagnoses", {
      method: "OPTIONS",
      headers: {
        Origin: ALLOWED,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type",
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get(ACAO)).toBe(ALLOWED);
    expect(res.headers.get("Access-Control-Allow-Methods")).toBe("GET, POST, OPTIONS");
    expect(res.headers.get("Access-Control-Allow-Headers")).toBe("Authorization, Content-Type");
  });

  it("許していない Origin のプリフライトには、許可の見出しを付けない", async () => {
    const res = await app.request("/api/diagnoses", {
      method: "OPTIONS",
      headers: { Origin: OTHER, "Access-Control-Request-Method": "POST" },
    });
    expect(res.headers.get(ACAO)).toBeNull();
    expect(res.headers.get("Access-Control-Allow-Methods")).toBeNull();
    expect(res.headers.get("Access-Control-Allow-Headers")).toBeNull();
  });
});

describe("本番の CORS", () => {
  const env = {
    ANTHROPIC_API_KEY: "test-anthropic",
    GITHUB_TOKEN: "test-github",
    SUPABASE_URL: "https://example.supabase.test",
    DATABASE_URL: "postgres://user:pass@localhost:1/db",
    ALLOWED_ORIGIN: ` ${ALLOWED}/ , https://second.example.test`,
  };

  it("ALLOWED_ORIGIN が欠けると 503 misconfigured で、名前だけ書く", async () => {
    for (const value of [undefined, "  ", "*"]) {
      const res = await createProductionApp({ ...env, ALLOWED_ORIGIN: value }).request(
        "/api/health",
      );
      expect(res.status).toBe(503);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe("misconfigured");
      expect(body.error.message).toBe(ERROR_MESSAGES.misconfigured);
    }
  });

  it("整えた Origin（複数）が通り、ほかは通らず、プリフライトは 401 にならない", async () => {
    const prod = createProductionApp(env);
    for (const origin of [ALLOWED, "https://second.example.test"]) {
      const res = await prod.request("/api/diagnoses", {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
      });
      expect(res.status).toBe(204);
      expect(res.headers.get(ACAO)).toBe(origin);
    }
    const health = await prod.request("/api/health", { headers: { Origin: OTHER } });
    expect(health.status).toBe(200);
    expect(health.headers.get(ACAO)).toBeNull();
  });
});

describe("手元の CORS", () => {
  it("localhost と 127.0.0.1 の 5173 が通り、ほかは通らない", async () => {
    expect(LOCAL_ALLOWED_ORIGINS).toEqual(["http://localhost:5173", "http://127.0.0.1:5173"]);
    for (const origin of LOCAL_ALLOWED_ORIGINS) {
      const res = await localApp.request("/api/health", { headers: { Origin: origin } });
      expect(res.headers.get(ACAO)).toBe(origin);
      const pre = await localApp.request("/api/diagnoses", {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
      });
      expect(pre.status).toBe(204);
      expect(pre.headers.get(ACAO)).toBe(origin);
    }
    const other = await localApp.request("/api/health", {
      headers: { Origin: "http://localhost:3000" },
    });
    expect(other.headers.get(ACAO)).toBeNull();
  });
});
