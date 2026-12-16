import type { AuthConfig } from "./config";

// Supabase の GitHub ログイン（PKCE の流れ）を、fetch と URL だけで行う小さな口。
// パッケージ（@supabase/supabase-js）は入れない。
// 流れ：
//   1. code_verifier を作って sessionStorage に置き、code_challenge（SHA-256）をつけて /auth/v1/authorize へ進む
//   2. 戻りは ?code=...（クエリ）。# には入らないので、# の URL の画面切り替えとぶつからない
//   3. /auth/v1/token?grant_type=pkce で code をアクセストークンに換える
//   4. URL から code を消す（history.replaceState。履歴にも残さない）
// トークンの値は、ログ・画面・エラーの文に出さない。

/** sessionStorage の最小の型（テストで差し替える）。 */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** fetch の差し替え口の型。 */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** history.replaceState の最小の型。 */
export interface HistoryLike {
  replaceState(data: unknown, unused: string, url?: string | URL | null): void;
}

export const VERIFIER_KEY = "nobishiro.auth.verifier";
export const SESSION_KEY = "nobishiro.auth.session";

/** 期限の何秒前から「切れた」とみなすか。 */
export const EXPIRY_MARGIN_SECONDS = 30;

/** ログインが終わらなかったときの決まった文（原因の本文は出さない）。 */
export const LOGIN_FAILED_MESSAGE = "ログインできませんでした。もう一度ためしてください。";
/** ログインの設定が足りないときの決まった文。 */
export const LOGIN_NOT_CONFIGURED_MESSAGE = "ログインの設定がまだ入っていません。";

/** bytes を base64url（= なし）にする。 */
export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** code_verifier を作る（32 バイトの乱数 → 43 文字）。 */
export function createCodeVerifier(
  fillRandom: (array: Uint8Array<ArrayBuffer>) => void = (array) => {
    crypto.getRandomValues(array);
  },
): string {
  const bytes = new Uint8Array(new ArrayBuffer(32));
  fillRandom(bytes);
  return base64UrlEncode(bytes);
}

/** code_challenge を作る（verifier の SHA-256 を base64url にしたもの）。 */
export async function createCodeChallenge(
  verifier: string,
  subtle: Pick<SubtleCrypto, "digest"> = crypto.subtle,
): Promise<string> {
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64UrlEncode(new Uint8Array(digest));
}

/** GitHub ログインへ進む URL を作る。 */
export function buildAuthorizeUrl(
  config: AuthConfig,
  redirectTo: string,
  codeChallenge: string,
): string {
  const params = new URLSearchParams({
    provider: "github",
    redirect_to: redirectTo,
    code_challenge: codeChallenge,
    code_challenge_method: "s256",
  });
  return `${config.supabaseUrl}/auth/v1/authorize?${params.toString()}`;
}

/** 戻ってくる URL。# を付けない（Supabase が ?code= を足す）。 */
export function redirectUrlOf(location: { origin: string; pathname: string }): string {
  return `${location.origin}${location.pathname}`;
}

/** 戻ってきた URL の読み取り結果。 */
export type AuthReturn = { kind: "none" } | { kind: "code"; code: string } | { kind: "error" };

/** URL の ?～（クエリ）から、コードまたはエラーを取り出す。値は返すだけで、どこにも出さない。 */
export function parseAuthReturn(search: string): AuthReturn {
  const params = new URLSearchParams(search);
  if (params.has("error") || params.has("error_code")) return { kind: "error" };
  const code = params.get("code");
  if (code) return { kind: "code", code };
  return { kind: "none" };
}

const AUTH_QUERY_KEYS = ["code", "error", "error_code", "error_description"];
const TOKEN_HASH_PATTERN = /(^|[#&])(access_token|refresh_token|provider_token|error)=/;

/** # の中に、トークンやエラーが入っているか（暗黙の流れで戻された場合に備える）。 */
export function hashHasAuthValues(hash: string): boolean {
  return TOKEN_HASH_PATTERN.test(hash);
}

/**
 * URL から、コード・エラー・トークンを消した相対 URL を作る。
 * # の中にトークンなどがあれば、# は「#/」にする。それ以外の # は残す。
 */
export function cleanedUrl(location: { pathname: string; search: string; hash: string }): string {
  const params = new URLSearchParams(location.search);
  for (const key of AUTH_QUERY_KEYS) params.delete(key);
  const query = params.toString();
  const hash = hashHasAuthValues(location.hash) ? "#/" : location.hash;
  return `${location.pathname}${query ? `?${query}` : ""}${hash}`;
}

/** URL を書き換える（履歴に足さない）。 */
export function replaceUrl(history: HistoryLike, url: string): void {
  history.replaceState(null, "", url);
}

/** コードをアクセストークンに換えた結果（使う分だけ）。 */
export interface TokenResult {
  accessToken: string;
  /** 切れる時刻（UNIX 秒）。 */
  expiresAt: number;
  /** ログインを延ばすための鍵。これで新しいアクセストークンをもらう。無いこともある。 */
  refreshToken?: string;
}

/** 切れる何秒前から、ログインを延ばすか（アクセストークンは 1 時間ほどで切れる）。 */
export const REFRESH_MARGIN_SECONDS = 300;

/** Supabase の /auth/v1/token の返事を、TokenResult にする。足りなければ決まった文の Error。 */
async function tokenFromResponse(response: Response, nowSeconds: number): Promise<TokenResult> {
  if (!response.ok) throw new Error(LOGIN_FAILED_MESSAGE);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error(LOGIN_FAILED_MESSAGE);
  }
  const record = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const accessToken = record.access_token;
  if (typeof accessToken !== "string" || accessToken === "") throw new Error(LOGIN_FAILED_MESSAGE);
  const expiresAt =
    typeof record.expires_at === "number"
      ? record.expires_at
      : nowSeconds + (typeof record.expires_in === "number" ? record.expires_in : 3600);
  const refreshToken = record.refresh_token;
  return typeof refreshToken === "string" && refreshToken !== ""
    ? { accessToken, expiresAt, refreshToken }
    : { accessToken, expiresAt };
}

/**
 * コードをアクセストークンに換える（POST /auth/v1/token?grant_type=pkce）。
 * 失敗したときは、返事の本文を使わず、決まった文の Error を投げる。
 */
export async function exchangeCode(
  config: AuthConfig,
  code: string,
  verifier: string,
  fetchImpl: FetchLike,
  nowSeconds: number,
): Promise<TokenResult> {
  let response: Response;
  try {
    response = await fetchImpl(`${config.supabaseUrl}/auth/v1/token?grant_type=pkce`, {
      method: "POST",
      headers: { apikey: config.anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
    });
  } catch {
    throw new Error(LOGIN_FAILED_MESSAGE);
  }
  return tokenFromResponse(response, nowSeconds);
}

/**
 * ログインを延ばす（POST /auth/v1/token?grant_type=refresh_token）。新しいアクセストークンをもらう。
 * 失敗したときは、返事の本文を使わず、決まった文の Error を投げる。
 */
export async function refreshSession(
  config: AuthConfig,
  refreshToken: string,
  fetchImpl: FetchLike,
  nowSeconds: number,
): Promise<TokenResult> {
  let response: Response;
  try {
    response = await fetchImpl(`${config.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: config.anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  } catch {
    throw new Error(LOGIN_FAILED_MESSAGE);
  }
  return tokenFromResponse(response, nowSeconds);
}

/** sessionStorage に写す形（延ばす鍵は入れない）。 */
function persisted(result: TokenResult): string {
  return JSON.stringify({ accessToken: result.accessToken, expiresAt: result.expiresAt });
}

/**
 * 今のトークンを持つ入れ物。メモリに持ち、アクセストークンは sessionStorage にも写す（再読み込みで消えないように）。
 * 延ばす鍵（refreshToken）はメモリにだけ持ち、sessionStorage には写さない（長く使える鍵なので、盗まれたときの被害を小さくする。Q26）。
 * そのため、読み込み直すと延ばせなくなり、アクセストークンが切れたら、もう一度ログインしてもらう。
 */
export function createTokenStore(storage: StorageLike | null, nowSeconds: () => number) {
  let current: TokenResult | null = null;
  let refreshing: Promise<string | null> | null = null;
  const listeners = new Set<() => void>();

  function notify() {
    for (const listener of listeners) listener();
  }

  function safe(action: () => void) {
    try {
      action();
    } catch {
      // sessionStorage が使えなくても、メモリだけで動かす。
    }
  }

  function load(): TokenResult | null {
    if (current) return current;
    if (!storage) return null;
    try {
      const raw = storage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      const record = (typeof parsed === "object" && parsed !== null ? parsed : {}) as Record<
        string,
        unknown
      >;
      if (typeof record.accessToken === "string" && typeof record.expiresAt === "number") {
        current = { accessToken: record.accessToken, expiresAt: record.expiresAt };
      }
    } catch {
      // 読めなければ、ログインしていない扱い。
    }
    return current;
  }

  function clear() {
    current = null;
    if (storage) safe(() => storage.removeItem(SESSION_KEY));
    notify();
  }

  return {
    /** トークンを受け取って置く。 */
    set(result: TokenResult) {
      current = result;
      if (storage) safe(() => storage.setItem(SESSION_KEY, persisted(result)));
      notify();
    },
    /**
     * 今のトークン（延ばさない）。期限が切れていたら null。
     * 延ばす鍵が無ければ、捨てる（もう一度ログインしてもらう）。鍵があれば、getFresh で延ばせるので捨てない。
     */
    get(): string | null {
      const session = load();
      if (!session) return null;
      if (session.expiresAt - EXPIRY_MARGIN_SECONDS <= nowSeconds()) {
        if (!session.refreshToken) clear();
        return null;
      }
      return session.accessToken;
    },
    /**
     * 今のトークン。切れそう（REFRESH_MARGIN_SECONDS 秒前）なら、延ばす鍵で延ばしてから返す。
     * 延ばせなかったとき：今のトークンがまだ使えればそれを返す。使えなければ捨てて null。
     * 同時に何度呼ばれても、延ばすのは 1 回だけ。
     */
    async getFresh(
      refresh: (refreshToken: string) => Promise<TokenResult>,
    ): Promise<string | null> {
      const session = load();
      if (!session) return null;
      if (session.expiresAt - REFRESH_MARGIN_SECONDS > nowSeconds()) return session.accessToken;
      const refreshToken = session.refreshToken;
      if (!refreshToken) return this.get();
      refreshing ??= refresh(refreshToken)
        .then((result) => {
          // 延ばしている間にログアウト・401・ログインし直しがあれば、そちらを勝たせる（ログインを戻さない）。
          if (current !== session) return current?.accessToken ?? null;
          // 新しい鍵が返らなければ、今の鍵を使い続ける。
          const next = { ...result, refreshToken: result.refreshToken ?? refreshToken };
          current = next;
          if (storage) safe(() => storage.setItem(SESSION_KEY, persisted(next)));
          notify();
          return next.accessToken;
        })
        .catch(() => {
          // すでに捨てられた・置きかわっていれば、何もしない。
          if (current !== session) return current?.accessToken ?? null;
          if (session.expiresAt - EXPIRY_MARGIN_SECONDS > nowSeconds()) return session.accessToken;
          clear();
          return null;
        })
        .finally(() => {
          refreshing = null;
        });
      return refreshing;
    },
    /** ログインしているか（使えるトークンか、延ばす鍵がある）。捨てない（画面の描画中に呼んでよい）。 */
    has(): boolean {
      const session = load();
      if (session === null) return false;
      return (
        session.expiresAt - EXPIRY_MARGIN_SECONDS > nowSeconds() || Boolean(session.refreshToken)
      );
    },
    /** 期限にかかわらず、ログインの記録があるか（切れたことを知らせるかどうかに使う）。 */
    exists(): boolean {
      return load() !== null;
    },
    /** ログアウト。トークンを捨てる。 */
    clear,
    /** 変わったときに呼ぶ関数を登録する（画面の表示を変えるため）。 */
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type TokenStore = ReturnType<typeof createTokenStore>;

/**
 * 今のトークンを取る（切れそうなら延ばす）。ログインの記録があるのに延ばせなければ「切れた」の印を付ける。
 * 印は、捨てる通知（watchSessionEnd）より先に立てる。そうしないと、はじめの画面の一言が次の描き直しまで出ない。
 * 延ばしている間に本人がログアウトしたときは、印を立て直さない（signOut が外した印を残す）。
 */
export async function getTokenMarkingExpiry(
  store: TokenStore,
  refresh: (refreshToken: string) => Promise<TokenResult>,
  setExpired: (expired: boolean) => void,
): Promise<string | null> {
  const had = store.exists();
  if (had) setExpired(true);
  const token = await store.getFresh(refresh);
  if (token !== null) setExpired(false);
  return token;
}

/**
 * ログインしていた状態から、していない状態に変わったとき（ログアウト・401・期限切れ）に onEnd を呼ぶ。
 * 呼び出し側は、取っておいた API の結果を消し、はじめの画面へ戻す。
 */
export function watchSessionEnd(store: TokenStore, onEnd: () => void): () => void {
  let wasSignedIn = store.has();
  return store.subscribe(() => {
    const now = store.has();
    if (wasSignedIn && !now) onEnd();
    wasSignedIn = now;
  });
}

/** 戻ってきたあとの処理の結果。 */
export type CompleteResult = "none" | "signed-in" | "failed";

/**
 * 戻ってきた URL を処理する。コードがあればトークンに換えて store に置く。
 * URL からは、コード・エラー・トークンを先に消す（履歴にも残さない）。
 * 成功したら、# を質問の画面（#/questions）にする。
 */
export async function completeLoginFromUrl(options: {
  config: AuthConfig | null;
  location: { pathname: string; search: string; hash: string };
  history: HistoryLike;
  storage: StorageLike | null;
  store: TokenStore;
  fetchImpl: FetchLike;
  nowSeconds: () => number;
}): Promise<CompleteResult> {
  const { config, location, history, storage, store, fetchImpl, nowSeconds } = options;
  const ret = parseAuthReturn(location.search);
  const dirty = hashHasAuthValues(location.hash);
  if (ret.kind === "none" && !dirty) return "none";

  // まず URL から消す。あとの処理で失敗しても、値が URL に残らない。
  const clean = cleanedUrl(location);
  replaceUrl(history, clean);

  // 戻ってきたら、code か error かにかかわらず、置いてあった verifier は捨てる。
  let verifier: string | null = null;
  if (storage) {
    try {
      verifier = storage.getItem(VERIFIER_KEY);
      storage.removeItem(VERIFIER_KEY);
    } catch {
      verifier = null;
    }
  }
  if (ret.kind !== "code") return ret.kind === "error" ? "failed" : "none";
  if (!config || !verifier) return "failed";

  try {
    store.set(await exchangeCode(config, ret.code, verifier, fetchImpl, nowSeconds()));
  } catch {
    return "failed";
  }
  replaceUrl(history, `${clean.split("#")[0]}#/questions`);
  return "signed-in";
}

/** ログインを始める。verifier を置いて、GitHub ログインの URL を返す。 */
export async function beginLogin(options: {
  config: AuthConfig | null;
  location: { origin: string; pathname: string };
  storage: StorageLike | null;
}): Promise<string> {
  const { config, location, storage } = options;
  if (!config) throw new Error(LOGIN_NOT_CONFIGURED_MESSAGE);
  if (!storage) throw new Error(LOGIN_FAILED_MESSAGE);
  const verifier = createCodeVerifier();
  try {
    storage.setItem(VERIFIER_KEY, verifier);
  } catch {
    throw new Error(LOGIN_FAILED_MESSAGE);
  }
  return buildAuthorizeUrl(config, redirectUrlOf(location), await createCodeChallenge(verifier));
}

/** はじめの画面の「ログイン」を押したときの行き先。見本（mock・demo）は今のまま質問へ。 */
export function decideLoginAction(
  mode: "mock" | "api" | "demo",
  signedIn: boolean,
): "questions" | "github" {
  if (mode !== "api") return "questions";
  return signedIn ? "questions" : "github";
}

/**
 * はじめの画面のボタンの文。本物のモード（api）でログインしているときは「診断を始める」（押すと質問へ）。
 * それ以外（ログインしていない・見本）は、今までどおり「GitHub でログイン」。
 */
export function startButtonLabel(mode: "mock" | "api" | "demo", signedIn: boolean): string {
  return mode === "api" && signedIn ? "診断を始める" : "GitHub でログイン";
}
