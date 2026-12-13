import { DiagnosisSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import activityExample from "../../../shared/examples/some-activity.json";
import { createApp } from "../app";
import { createBearerAuth } from "../auth";
import { createMemoryStore } from "../store";
import {
  createSupabaseJwtVerifier,
  defaultJwksFetcher,
  getSubtle,
  type JsonWebKeyLike,
  JWKS_CACHE_TTL_MS,
  JWKS_MAX_STALE_MS,
} from "./supabase-jwt";

const SUPABASE_URL = "https://example.supabase.co";
const ISSUER = `${SUPABASE_URL}/auth/v1`;
const USER_ID = "11111111-1111-4111-8111-111111111111";
const NOW_MS = 1_700_000_000_000;
const NOW_S = NOW_MS / 1000;

// generateKey・exportKey・sign は型が見えないので、最小の型で取り出す。
const subtle = getSubtle() as unknown as {
  generateKey(
    algorithm: { name: "ECDSA"; namedCurve: "P-256" },
    extractable: boolean,
    usages: string[],
  ): Promise<{ publicKey: unknown; privateKey: unknown }>;
  exportKey(format: "jwk", key: unknown): Promise<JsonWebKeyLike>;
  sign(
    algorithm: { name: "ECDSA"; hash: "SHA-256" },
    key: unknown,
    data: Uint8Array,
  ): Promise<ArrayBuffer>;
};

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function b64url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = [18, 12, 6, 0].map((s) => ALPHABET[(n >> s) & 63]);
    const count = Math.min(3, bytes.length - i) + 1;
    out += chars.slice(0, count).join("");
  }
  return out;
}
const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const jsonPart = (value: unknown) => b64url(ascii(JSON.stringify(value)));

const pair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
  "sign",
  "verify",
]);
const publicJwk = await subtle.exportKey("jwk", pair.publicKey);
const jwks = { keys: [{ ...publicJwk, kid: "key-1" }] };

async function makeToken(
  overrides: { header?: Record<string, unknown>; payload?: Record<string, unknown> } = {},
): Promise<string> {
  const header = { alg: "ES256", typ: "JWT", kid: "key-1", ...overrides.header };
  const payload = {
    sub: USER_ID,
    iss: ISSUER,
    aud: "authenticated",
    exp: NOW_S + 3600,
    ...overrides.payload,
  };
  const input = `${jsonPart(header)}.${jsonPart(payload)}`;
  const sig = await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, ascii(input));
  return `${input}.${b64url(new Uint8Array(sig))}`;
}

const verifier = createSupabaseJwtVerifier({
  env: { SUPABASE_URL },
  now: () => NOW_MS,
  jwks,
});

describe("createSupabaseJwtVerifier", () => {
  it("正しいトークンで userId（sub）が返る", async () => {
    expect(await verifier.verify(await makeToken())).toEqual({ userId: USER_ID });
  });

  it("user_metadata・app_metadata に login があっても、userId だけを返す（本人が書き換えられる欄は使わない）", async () => {
    const token = await makeToken({
      payload: {
        user_metadata: { user_name: "octocat", preferred_username: "other" },
        app_metadata: { user_name: "octocat" },
      },
    });
    expect(await verifier.verify(token)).toEqual({ userId: USER_ID });
  });

  it("署名を 1 文字変えると null", async () => {
    const token = await makeToken();
    const [h, p, s] = token.split(".") as [string, string, string];
    const i = 10;
    const swapped = (s[i] === "A" ? "B" : "A") + s.slice(i + 1);
    expect(await verifier.verify(`${h}.${p}.${s.slice(0, i)}${swapped}`)).toBeNull();
  });

  it("期限切れは null（ずれの許す幅の内なら通る）", async () => {
    expect(await verifier.verify(await makeToken({ payload: { exp: NOW_S - 3600 } }))).toBeNull();
    expect(await verifier.verify(await makeToken({ payload: { exp: NOW_S - 5 } }))).toEqual({
      userId: USER_ID,
    });
  });

  it("iss 違いは null", async () => {
    expect(
      await verifier.verify(await makeToken({ payload: { iss: "https://evil.example/auth/v1" } })),
    ).toBeNull();
  });

  it("aud 違いは null", async () => {
    expect(await verifier.verify(await makeToken({ payload: { aud: "anon" } }))).toBeNull();
  });

  it("sub が UUID でないと null", async () => {
    expect(await verifier.verify(await makeToken({ payload: { sub: "not-a-uuid" } }))).toBeNull();
  });

  it("kid が JWKS に無い・kid が無いと null", async () => {
    expect(await verifier.verify(await makeToken({ header: { kid: "other" } }))).toBeNull();
    expect(await verifier.verify(await makeToken({ header: { kid: undefined } }))).toBeNull();
  });

  it("alg が HS256・none なら、署名が付いていても null", async () => {
    expect(await verifier.verify(await makeToken({ header: { alg: "HS256" } }))).toBeNull();
    expect(await verifier.verify(await makeToken({ header: { alg: "none" } }))).toBeNull();
    const unsigned = `${jsonPart({ alg: "none", kid: "key-1" })}.${jsonPart({
      sub: USER_ID,
      iss: ISSUER,
      aud: "authenticated",
      exp: NOW_S + 3600,
    })}.`;
    expect(await verifier.verify(unsigned)).toBeNull();
  });

  it("壊れた形は null（例外で落ちない）", async () => {
    const token = await makeToken();
    const [h, p] = token.split(".") as [string, string, string];
    for (const bad of ["", "a.b", "a.b.c.d", "!!!.???.***", `${h}.${p}.`, `${h}.${p}.AAAA`]) {
      expect(await verifier.verify(bad)).toBeNull();
    }
  });

  it("JWKS は取得の関数から取り、時間のあいだ覚えておく", async () => {
    let calls = 0;
    let nowMs = NOW_MS;
    const urls: string[] = [];
    const fetching = createSupabaseJwtVerifier({
      env: { SUPABASE_URL },
      now: () => nowMs,
      fetchJwks: async (url) => {
        calls++;
        urls.push(url);
        return jwks;
      },
    });
    const token = await makeToken({ payload: { exp: NOW_S + 7200 } });
    expect(await fetching.verify(token)).toEqual({ userId: USER_ID });
    expect(await fetching.verify(token)).toEqual({ userId: USER_ID });
    expect(calls).toBe(1);
    expect(urls[0]).toBe(`${ISSUER}/.well-known/jwks.json`);
    nowMs += JWKS_CACHE_TTL_MS + 1;
    expect(await fetching.verify(token)).toEqual({ userId: USER_ID });
    expect(calls).toBe(2);
  });

  it("取得に失敗し続けると、古い鍵は上限の時間まで使い、過ぎたら null", async () => {
    let nowMs = NOW_MS;
    let failing = false;
    const flaky = createSupabaseJwtVerifier({
      env: { SUPABASE_URL },
      now: () => nowMs,
      fetchJwks: async () => {
        if (failing) throw new Error("network");
        return jwks;
      },
    });
    const token = await makeToken({ payload: { exp: NOW_S + 3 * 3600 } });
    expect(await flaky.verify(token)).toEqual({ userId: USER_ID });
    failing = true;
    nowMs += JWKS_CACHE_TTL_MS + 1;
    // 上限の内側：古い鍵でまだ通る
    expect(await flaky.verify(token)).toEqual({ userId: USER_ID });
    nowMs = NOW_MS + JWKS_MAX_STALE_MS + 1;
    // 上限を過ぎた：null
    expect(await flaky.verify(token)).toBeNull();
  });

  it("鍵を取れなかったとき onFailure に jwks_fetch_failed だけが渡る（例外の文は渡らない）", async () => {
    const broken = createSupabaseJwtVerifier({
      env: { SUPABASE_URL },
      now: () => NOW_MS,
      fetchJwks: async () => {
        throw new Error("secret-network-detail");
      },
    });
    const reasons: string[] = [];
    const token = await makeToken();
    expect(await broken.verify(token, { onFailure: (reason) => reasons.push(reason) })).toBeNull();
    expect(reasons).toEqual(["jwks_fetch_failed"]);
    // 取れているとき（持っている鍵）は呼ばれない。
    const none: string[] = [];
    expect(await verifier.verify(token, { onFailure: (reason) => none.push(reason) })).toEqual({
      userId: USER_ID,
    });
    expect(none).toEqual([]);
  });

  it("匿名サインイン（is_anonymous: true）は null", async () => {
    expect(await verifier.verify(await makeToken({ payload: { is_anonymous: true } }))).toBeNull();
    expect(await verifier.verify(await makeToken({ payload: { is_anonymous: false } }))).toEqual({
      userId: USER_ID,
    });
  });

  it("同時に来ても、JWKS を取りに行くのは 1 回", async () => {
    let calls = 0;
    const shared = createSupabaseJwtVerifier({
      env: { SUPABASE_URL },
      now: () => NOW_MS,
      fetchJwks: async () => {
        calls++;
        await new Promise<void>((resolve) => setTimeout(resolve, 10));
        return jwks;
      },
    });
    const token = await makeToken();
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => shared.verify(token)));
    expect(results.every((r) => r?.userId === USER_ID)).toBe(true);
    expect(calls).toBe(1);
  });

  it("既定の取得は、時間切れの印（signal）つきで fetch する", async () => {
    const original = globalThis.fetch;
    let seen: { signal?: unknown } | undefined;
    globalThis.fetch = (async (_url: unknown, init?: { signal?: unknown }) => {
      seen = init;
      return { ok: true, json: async () => jwks };
    }) as unknown as typeof globalThis.fetch;
    try {
      await defaultJwksFetcher("https://example.supabase.co/x");
    } finally {
      globalThis.fetch = original;
    }
    expect(seen?.signal).toBeTruthy();
  });

  it("JWKS の取得に失敗しても例外にならず null", async () => {
    const failing = createSupabaseJwtVerifier({
      env: { SUPABASE_URL },
      now: () => NOW_MS,
      fetchJwks: async () => {
        throw new Error("network");
      },
    });
    expect(await failing.verify(await makeToken())).toBeNull();
  });
});

describe("createBearerAuth と組み合わせる", () => {
  const sample = DiagnosisSchema.parse(activityExample);
  const app = createApp({
    store: createMemoryStore({ diagnoses: [sample], notebooks: [] }),
    auth: createBearerAuth(
      createSupabaseJwtVerifier({ env: { SUPABASE_URL }, now: () => NOW_MS, jwks }),
    ),
  });

  it("本物の JWT で 200、壊れた JWT で 401", async () => {
    const good = await makeToken({ payload: { sub: sample.userId } });
    const ok = await app.request("/api/diagnoses/latest", {
      headers: { Authorization: `Bearer ${good}` },
    });
    expect(ok.status).toBe(200);
    const bad = await app.request("/api/diagnoses/latest", {
      headers: { Authorization: `Bearer ${good}x` },
    });
    expect(bad.status).toBe(401);
  });
});
