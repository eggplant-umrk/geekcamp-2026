import { describe, expect, it } from "vitest";
import {
  createTokenStore,
  exchangeCode,
  getTokenMarkingExpiry,
  LOGIN_FAILED_MESSAGE,
  REFRESH_MARGIN_SECONDS,
  refreshSession,
  SESSION_KEY,
  type StorageLike,
  type TokenResult,
  watchSessionEnd,
} from "./supabaseAuth";

// ログインを延ばす（refresh token）。本物の Supabase は呼ばない。

const config = { supabaseUrl: "https://example.supabase.co", anonKey: "public-key-for-test" };
const OLD = "old-access-token-for-test";
const NEW = "new-access-token-for-test";
const REFRESH = "refresh-token-for-test";

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("refresh token を受け取る・使う", () => {
  it("コードを換えた返事の refresh_token を持つ", async () => {
    const result = await exchangeCode(
      config,
      "code",
      "verifier",
      async () => json({ access_token: OLD, expires_in: 3600, refresh_token: REFRESH }),
      1000,
    );
    expect(result).toEqual({ accessToken: OLD, expiresAt: 4600, refreshToken: REFRESH });
  });

  it("延ばす要求の形：URL・apikey・body", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const result = await refreshSession(
      config,
      REFRESH,
      async (url, init) => {
        seen.push({ url, init });
        return json({ access_token: NEW, expires_in: 3600, refresh_token: "next-refresh" });
      },
      2000,
    );
    expect(seen[0]?.url).toBe("https://example.supabase.co/auth/v1/token?grant_type=refresh_token");
    expect(seen[0]?.init?.headers).toMatchObject({ apikey: config.anonKey });
    expect(JSON.parse(String(seen[0]?.init?.body))).toEqual({ refresh_token: REFRESH });
    expect(result).toEqual({ accessToken: NEW, expiresAt: 5600, refreshToken: "next-refresh" });
  });

  it("延ばすのに失敗した文に、鍵や返事の本文は出ない", async () => {
    const error = await refreshSession(
      config,
      REFRESH,
      async () => json({ error: `bad ${REFRESH}` }, 400),
      0,
    ).catch((e) => e);
    expect(error.message).toBe(LOGIN_FAILED_MESSAGE);
    expect(error.message).not.toContain(REFRESH);
  });
});

describe("getFresh（切れそうなら延ばす）", () => {
  const session = (expiresAt: number): TokenResult => ({
    accessToken: OLD,
    expiresAt,
    refreshToken: REFRESH,
  });

  it("まだ余裕があれば、延ばさずに今のトークン", async () => {
    let calls = 0;
    const store = createTokenStore(null, () => 1000);
    store.set(session(1000 + REFRESH_MARGIN_SECONDS + 10));
    const token = await store.getFresh(async () => {
      calls++;
      return { accessToken: NEW, expiresAt: 9999 };
    });
    expect(token).toBe(OLD);
    expect(calls).toBe(0);
  });

  it("時間をおいて切れていても、延ばして新しいトークンを返す（ログインは終わらない）", async () => {
    const storage = memoryStorage();
    let now = 1000;
    const store = createTokenStore(storage, () => now);
    let ended = 0;
    store.set(session(1100));
    watchSessionEnd(store, () => ended++);
    now = 5000; // 1 時間以上たった
    expect(store.has()).toBe(true); // 延ばす鍵があるので、ログインしている扱い
    const token = await store.getFresh(async (refreshToken) => {
      expect(refreshToken).toBe(REFRESH);
      return { accessToken: NEW, expiresAt: 8600 };
    });
    expect(token).toBe(NEW);
    expect(ended).toBe(0);
    // sessionStorage には、延ばす鍵を写さない（アクセストークンと期限だけ）。
    const saved = JSON.parse(storage.data.get(SESSION_KEY) ?? "{}");
    expect(saved).toEqual({ accessToken: NEW, expiresAt: 8600 });
    expect(storage.data.get(SESSION_KEY)).not.toContain(REFRESH);
    // 新しい鍵が返らなければ、今の鍵を使い続ける（同じ store の中で、もう一度延ばせる）。
    now = 9000;
    let used = "";
    await store.getFresh(async (refreshToken) => {
      used = refreshToken;
      return { accessToken: "third", expiresAt: 12600 };
    });
    expect(used).toBe(REFRESH);
  });

  it("同時に何度呼ばれても、延ばすのは 1 回だけ", async () => {
    let calls = 0;
    const store = createTokenStore(null, () => 5000);
    store.set(session(1100));
    const refresh = async () => {
      calls++;
      return { accessToken: NEW, expiresAt: 8600 };
    };
    const tokens = await Promise.all([
      store.getFresh(refresh),
      store.getFresh(refresh),
      store.getFresh(refresh),
    ]);
    expect(tokens).toEqual([NEW, NEW, NEW]);
    expect(calls).toBe(1);
  });

  it("延ばせず、トークンも切れていれば、捨てて null（ログインが終わる）", async () => {
    const store = createTokenStore(null, () => 5000);
    let ended = 0;
    store.set(session(1100));
    watchSessionEnd(store, () => ended++);
    const token = await store.getFresh(async () => {
      throw new Error("x");
    });
    expect(token).toBeNull();
    expect(store.has()).toBe(false);
    expect(ended).toBe(1);
  });

  it("延ばせなくても、トークンがまだ使えれば、それを返す（ログインは終わらない）", async () => {
    const store = createTokenStore(null, () => 1000);
    store.set(session(1000 + 100)); // 5 分以内だが、30 秒より先
    const token = await store.getFresh(async () => {
      throw new Error("通信の失敗");
    });
    expect(token).toBe(OLD);
    expect(store.has()).toBe(true);
  });

  it("読み込み直す（新しい store）と、延ばす鍵は無い。切れていれば null で、記録はあるので「切れた」と分かる", async () => {
    const storage = memoryStorage();
    createTokenStore(storage, () => 1000).set(session(1100));
    expect(storage.data.get(SESSION_KEY)).not.toContain(REFRESH);
    const reloaded = createTokenStore(storage, () => 5000);
    expect(reloaded.exists()).toBe(true);
    expect(reloaded.has()).toBe(false);
    expect(await reloaded.getFresh(async () => ({ accessToken: NEW, expiresAt: 9999 }))).toBeNull();
    expect(reloaded.exists()).toBe(false);
  });

  it("延ばす鍵が無い古いログインは、今までどおり切れたら null", async () => {
    let now = 1000;
    const store = createTokenStore(null, () => now);
    store.set({ accessToken: OLD, expiresAt: 1100 });
    now = 5000;
    expect(store.has()).toBe(false);
    expect(await store.getFresh(async () => ({ accessToken: NEW, expiresAt: 9999 }))).toBeNull();
  });
});

describe("延ばしている最中のログアウト", () => {
  const session: TokenResult = { accessToken: OLD, expiresAt: 1100, refreshToken: REFRESH };

  it("延ばしの途中で clear したら、返事が届いてもログインは戻らず、sessionStorage にも戻らない", async () => {
    const storage = memoryStorage();
    const store = createTokenStore(storage, () => 5000);
    store.set(session);
    let release: (value: TokenResult) => void = () => {};
    const pending = store.getFresh(
      () =>
        new Promise<TokenResult>((resolve) => {
          release = resolve;
        }),
    );
    store.clear();
    release({ accessToken: NEW, expiresAt: 8600 });
    expect(await pending).toBeNull();
    expect(store.has()).toBe(false);
    expect(storage.data.has(SESSION_KEY)).toBe(false);
  });

  it("延ばしの途中で clear したら、延ばしが失敗しても何も起きない（通知は 1 回だけ）", async () => {
    const store = createTokenStore(null, () => 5000);
    store.set(session);
    let ended = 0;
    watchSessionEnd(store, () => ended++);
    let fail: (error: Error) => void = () => {};
    const pending = store.getFresh(
      () =>
        new Promise<TokenResult>((_, reject) => {
          fail = reject;
        }),
    );
    store.clear();
    fail(new Error("x"));
    expect(await pending).toBeNull();
    expect(ended).toBe(1);
  });
});

describe("getTokenMarkingExpiry（切れたことの印）", () => {
  const session: TokenResult = { accessToken: OLD, expiresAt: 1100, refreshToken: REFRESH };

  it("延ばせずに切れたとき、捨てる通知が飛ぶ時点で、印はもう立っている", async () => {
    const store = createTokenStore(null, () => 5000);
    store.set(session);
    let expired = false;
    let seenAtEnd: boolean | null = null;
    watchSessionEnd(store, () => {
      seenAtEnd = expired;
    });
    const token = await getTokenMarkingExpiry(
      store,
      async () => {
        throw new Error("x");
      },
      (value) => {
        expired = value;
      },
    );
    expect(token).toBeNull();
    expect(seenAtEnd).toBe(true);
    expect(expired).toBe(true);
  });

  it("延ばせたときは、印を外す", async () => {
    const store = createTokenStore(null, () => 5000);
    store.set(session);
    let expired = false;
    const token = await getTokenMarkingExpiry(
      store,
      async () => ({ accessToken: NEW, expiresAt: 8600 }),
      (value) => {
        expired = value;
      },
    );
    expect(token).toBe(NEW);
    expect(expired).toBe(false);
  });

  it("ログインの記録が無ければ、印は付けない", async () => {
    const store = createTokenStore(null, () => 5000);
    let expired = false;
    const token = await getTokenMarkingExpiry(
      store,
      async () => ({ accessToken: NEW, expiresAt: 8600 }),
      (value) => {
        expired = value;
      },
    );
    expect(token).toBeNull();
    expect(expired).toBe(false);
  });
});
