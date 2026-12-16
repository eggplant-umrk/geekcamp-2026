import { app } from "@next-commit/api";
import { describe, expect, it } from "vitest";
import { createApiClient, createFetchers } from "../api/client";
import { endpoints } from "../api/endpoints";
import { parseAuthConfig } from "./config";
import {
  base64UrlEncode,
  beginLogin,
  buildAuthorizeUrl,
  cleanedUrl,
  completeLoginFromUrl,
  createCodeChallenge,
  createCodeVerifier,
  createTokenStore,
  decideLoginAction,
  exchangeCode,
  LOGIN_FAILED_MESSAGE,
  parseAuthReturn,
  SESSION_KEY,
  type StorageLike,
  startButtonLabel,
  VERIFIER_KEY,
  watchSessionEnd,
} from "./supabaseAuth";

// 本物の Supabase にはつながない。偽の fetch・偽の storage・偽の history で確かめる。
// ここに出てくるトークン・コードは、テストのための作り物の文字列。

const config = { supabaseUrl: "https://example.supabase.co", anonKey: "public-key-for-test" };
const FAKE_TOKEN = "fake-access-token-for-test";
const FAKE_CODE = "fake-code-for-test";

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

function fakeHistory() {
  const urls: string[] = [];
  return {
    urls,
    replaceState: (_data: unknown, _unused: string, url?: string | URL | null) =>
      void urls.push(String(url)),
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

describe("設定", () => {
  it("どちらかが空なら null、スラッシュは外す", () => {
    expect(parseAuthConfig("", "k")).toBeNull();
    expect(parseAuthConfig("https://a.supabase.co", undefined)).toBeNull();
    expect(parseAuthConfig("https://a.supabase.co/", " k ")).toEqual({
      supabaseUrl: "https://a.supabase.co",
      anonKey: "k",
    });
  });
});

describe("PKCE の部品", () => {
  it("verifier は 43 文字の base64url、challenge は RFC 7636 の例と同じ", async () => {
    expect(createCodeVerifier()).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(base64UrlEncode(new Uint8Array([251, 255]))).toBe("-_8");
    // RFC 7636 付録 B の例
    expect(await createCodeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("ログインの URL は authorize で、provider・redirect_to・challenge を持つ（# は付けない）", () => {
    const url = new URL(buildAuthorizeUrl(config, "http://localhost:5173/", "chal"));
    expect(url.origin + url.pathname).toBe("https://example.supabase.co/auth/v1/authorize");
    expect(url.searchParams.get("provider")).toBe("github");
    expect(url.searchParams.get("redirect_to")).toBe("http://localhost:5173/");
    expect(url.searchParams.get("code_challenge")).toBe("chal");
    expect(url.searchParams.get("code_challenge_method")).toBe("s256");
  });

  it("beginLogin は verifier を置き、戻り先は origin + pathname", async () => {
    const storage = memoryStorage();
    const url = new URL(
      await beginLogin({
        config,
        location: { origin: "https://nobishiro-m79.pages.dev", pathname: "/" },
        storage,
      }),
    );
    expect(storage.data.get(VERIFIER_KEY)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.searchParams.get("redirect_to")).toBe("https://nobishiro-m79.pages.dev/");
  });

  it("設定が無ければ決まった文で失敗する", async () => {
    await expect(
      beginLogin({
        config: null,
        location: { origin: "http://x", pathname: "/" },
        storage: memoryStorage(),
      }),
    ).rejects.toThrow("ログインの設定がまだ入っていません。");
  });
});

describe("戻ってきた URL", () => {
  it("?code= からコードを取り出す。何も無ければ none、error は error", () => {
    expect(parseAuthReturn(`?code=${FAKE_CODE}`)).toEqual({ kind: "code", code: FAKE_CODE });
    expect(parseAuthReturn("")).toEqual({ kind: "none" });
    expect(parseAuthReturn("?error=access_denied&error_description=x")).toEqual({ kind: "error" });
  });

  it("URL から code・error を消し、ほかのクエリと # は残す", () => {
    const search = `?code=${FAKE_CODE}&demo=freshman`;
    expect(cleanedUrl({ pathname: "/", search, hash: "#/" })).toBe("/?demo=freshman#/");
    expect(cleanedUrl({ pathname: "/", search: `?code=${FAKE_CODE}`, hash: "" })).toBe("/");
  });

  it("# にトークンが入っていたら、# は #/ にする", () => {
    const hash = `#access_token=${FAKE_TOKEN}&x=1`;
    expect(cleanedUrl({ pathname: "/", search: "", hash })).toBe("/#/");
  });
});

describe("コードをトークンに換える", () => {
  it("要求の形：URL・apikey・body。結果に期限が付く", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const result = await exchangeCode(
      config,
      FAKE_CODE,
      "verifier-x",
      async (url, init) => {
        seen.push({ url, init });
        return jsonResponse({ access_token: FAKE_TOKEN, expires_in: 3600 });
      },
      1000,
    );
    expect(seen[0]?.url).toBe("https://example.supabase.co/auth/v1/token?grant_type=pkce");
    expect(seen[0]?.init?.method).toBe("POST");
    expect(seen[0]?.init?.headers).toMatchObject({ apikey: config.anonKey });
    expect(JSON.parse(String(seen[0]?.init?.body))).toEqual({
      auth_code: FAKE_CODE,
      code_verifier: "verifier-x",
    });
    expect(result).toEqual({ accessToken: FAKE_TOKEN, expiresAt: 4600 });
  });

  it("失敗の文に、トークン・コード・返事の本文は出ない", async () => {
    const failures = [
      async () => jsonResponse({ error: `bad ${FAKE_TOKEN} ${FAKE_CODE}` }, 400),
      async () => jsonResponse({ nothing: true }),
      async () => {
        throw new Error(`network ${FAKE_TOKEN}`);
      },
    ];
    for (const fetchImpl of failures) {
      const error = await exchangeCode(config, FAKE_CODE, "v", fetchImpl, 0).catch((e) => e);
      expect(error).toBeInstanceOf(Error);
      expect(error.message).toBe(LOGIN_FAILED_MESSAGE);
      expect(error.message).not.toContain(FAKE_TOKEN);
      expect(error.message).not.toContain(FAKE_CODE);
    }
  });
});

describe("completeLoginFromUrl", () => {
  const okFetch = async () => jsonResponse({ access_token: FAKE_TOKEN, expires_in: 3600 });

  it("コードを換えて store に置き、URL から消して #/questions にする", async () => {
    const storage = memoryStorage({ [VERIFIER_KEY]: "v" });
    const history = fakeHistory();
    const store = createTokenStore(storage, () => 1000);
    const result = await completeLoginFromUrl({
      config,
      location: { pathname: "/", search: `?code=${FAKE_CODE}`, hash: "#/" },
      history,
      storage,
      store,
      fetchImpl: okFetch,
      nowSeconds: () => 1000,
    });
    expect(result).toBe("signed-in");
    expect(store.get()).toBe(FAKE_TOKEN);
    expect(storage.data.has(VERIFIER_KEY)).toBe(false);
    expect(history.urls).toEqual(["/#/", "/#/questions"]);
    for (const url of history.urls) expect(url).not.toContain(FAKE_CODE);
  });

  it("verifier が無い・換えるのに失敗したら failed。URL からは消え、トークンは置かれない", async () => {
    for (const verifier of [undefined, "v"]) {
      const storage = memoryStorage(verifier ? { [VERIFIER_KEY]: verifier } : {});
      const history = fakeHistory();
      const store = createTokenStore(storage, () => 1000);
      const result = await completeLoginFromUrl({
        config,
        location: { pathname: "/", search: `?code=${FAKE_CODE}`, hash: "" },
        history,
        storage,
        store,
        fetchImpl: async () => jsonResponse({}, 400),
        nowSeconds: () => 1000,
      });
      expect(result).toBe("failed");
      expect(store.get()).toBeNull();
      expect(history.urls).toEqual(["/"]);
    }
  });

  it("?error= で戻ったときも、置いてあった verifier を消す", async () => {
    const storage = memoryStorage({ [VERIFIER_KEY]: "v" });
    const history = fakeHistory();
    const result = await completeLoginFromUrl({
      config,
      location: { pathname: "/", search: "?error=access_denied", hash: "#/" },
      history,
      storage,
      store: createTokenStore(storage, () => 0),
      fetchImpl: okFetch,
      nowSeconds: () => 0,
    });
    expect(result).toBe("failed");
    expect(storage.data.has(VERIFIER_KEY)).toBe(false);
    expect(history.urls).toEqual(["/#/"]);
  });

  it("戻りでなければ何もしない（URL も触らない）", async () => {
    const history = fakeHistory();
    const result = await completeLoginFromUrl({
      config,
      location: { pathname: "/", search: "?demo=freshman", hash: "#/" },
      history,
      storage: memoryStorage(),
      store: createTokenStore(null, () => 0),
      fetchImpl: okFetch,
      nowSeconds: () => 0,
    });
    expect(result).toBe("none");
    expect(history.urls).toEqual([]);
  });
});

describe("トークンの入れ物", () => {
  it("再読み込み（新しい store）でも sessionStorage から戻る。ログアウトで消える", () => {
    const storage = memoryStorage();
    const first = createTokenStore(storage, () => 100);
    first.set({ accessToken: FAKE_TOKEN, expiresAt: 1000 });
    expect(createTokenStore(storage, () => 100).get()).toBe(FAKE_TOKEN);
    first.clear();
    expect(storage.data.has(SESSION_KEY)).toBe(false);
    expect(createTokenStore(storage, () => 100).get()).toBeNull();
  });

  it("期限が切れたら null にして捨てる（リフレッシュはしない）", () => {
    const storage = memoryStorage();
    let now = 100;
    const store = createTokenStore(storage, () => now);
    store.set({ accessToken: FAKE_TOKEN, expiresAt: 200 });
    expect(store.get()).toBe(FAKE_TOKEN);
    now = 175; // 期限の 30 秒前を過ぎた
    expect(store.has()).toBe(false);
    expect(store.get()).toBeNull();
    expect(storage.data.has(SESSION_KEY)).toBe(false);
  });

  it("ログアウト・期限切れ（401 の clear も同じ）のときだけ終了の関数が呼ばれる", () => {
    let now = 100;
    const store = createTokenStore(null, () => now);
    let ended = 0;
    watchSessionEnd(store, () => ended++);
    store.set({ accessToken: FAKE_TOKEN, expiresAt: 1000 });
    expect(ended).toBe(0); // ログインしたときは呼ばない
    store.clear();
    expect(ended).toBe(1);
    store.clear(); // すでにログインしていないので、数えない
    expect(ended).toBe(1);
    store.set({ accessToken: FAKE_TOKEN, expiresAt: 200 });
    now = 175;
    expect(store.get()).toBeNull(); // 期限切れで捨てる
    expect(ended).toBe(2);
  });

  it("clear で購読している関数が呼ばれる", () => {
    const store = createTokenStore(null, () => 0);
    let count = 0;
    store.subscribe(() => count++);
    store.set({ accessToken: FAKE_TOKEN, expiresAt: 100 });
    store.clear();
    expect(count).toBe(2);
  });
});

describe("Authorization と見本モード", () => {
  it("トークンがあれば Authorization: Bearer が付き、無ければ付かない", async () => {
    const seen: (string | null)[] = [];
    const api = createApiClient("http://localhost", async (input, init) => {
      const request = new Request(input, init);
      seen.push(request.headers.get("Authorization"));
      return app.request(request);
    });
    const store = createTokenStore(null, () => 0);
    const fetchers = createFetchers(api, () => store.get());
    await fetchers.fetchNotebook().catch(() => undefined);
    store.set({ accessToken: FAKE_TOKEN, expiresAt: 1000 });
    await fetchers.fetchNotebook().catch(() => undefined);
    expect(seen).toEqual([null, `Bearer ${FAKE_TOKEN}`]);
    expect(endpoints.notebook).toBe("/api/notebook");
  });

  it("見本（mock・demo）はログインの URL へ進まず質問へ。api は未ログインだけ GitHub へ", () => {
    expect(decideLoginAction("mock", false)).toBe("questions");
    expect(decideLoginAction("demo", false)).toBe("questions");
    expect(decideLoginAction("api", false)).toBe("github");
    expect(decideLoginAction("api", true)).toBe("questions");
  });

  it("はじめの画面のボタン：本物のモードでログインしているときだけ「診断を始める」", () => {
    expect(startButtonLabel("api", true)).toBe("診断を始める");
    expect(startButtonLabel("api", false)).toBe("GitHub でログイン");
    expect(startButtonLabel("mock", false)).toBe("GitHub でログイン");
    expect(startButtonLabel("demo", false)).toBe("GitHub でログイン");
    expect(startButtonLabel("demo", true)).toBe("GitHub でログイン");
  });
});
