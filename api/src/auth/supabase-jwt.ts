import type { AccessTokenVerifier } from "../auth";

// Supabase Auth のアクセストークン（JWT）を、Web Crypto で確かめる本物の実装。
// 新しいパッケージは入れない。lib に DOM と Node の型が無いので、使う分だけ最小の型を書く。
// 確かめに落ちたときは、例外ではなく null を返す。

/** 取ってきた鍵（JWKS）を覚えておく時間（ミリ秒）。 */
export const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;
/**
 * 取得に失敗し続けたとき、古い鍵を使い続けてよい時間（ミリ秒）。
 * これを過ぎたら鍵は無いものとして扱い、null を返す（失効した鍵で通し続けないため）。
 */
export const JWKS_MAX_STALE_MS = 60 * 60 * 1000;
/** JWKS の取得を待つ時間（ミリ秒）。 */
export const JWKS_FETCH_TIMEOUT_MS = 5_000;
/** exp・nbf の確かめで許す時刻のずれ（秒）。 */
export const CLOCK_SKEW_SECONDS = 30;
/** aud に求める値。 */
export const EXPECTED_AUDIENCE = "authenticated";

/** JSON Web Key（使う分だけ）。 */
export interface JsonWebKeyLike {
  kty?: string;
  crv?: string;
  kid?: string;
  x?: string;
  y?: string;
  [key: string]: unknown;
}

/** JWKS（JSON Web Key の配列を持つ形）。 */
export interface JwksLike {
  keys: JsonWebKeyLike[];
}

/** Web Crypto の SubtleCrypto のうち、使う分だけの型。 */
export interface SubtleCryptoLike {
  importKey(
    format: "jwk",
    keyData: JsonWebKeyLike,
    algorithm: { name: "ECDSA"; namedCurve: "P-256" },
    extractable: boolean,
    keyUsages: string[],
  ): Promise<unknown>;
  verify(
    algorithm: { name: "ECDSA"; hash: "SHA-256" },
    key: unknown,
    signature: Uint8Array,
    data: Uint8Array,
  ): Promise<boolean>;
}

/** グローバルの crypto.subtle を、型が見えないので globalThis から取り出す。 */
export function getSubtle(): SubtleCryptoLike {
  const subtle = (globalThis as unknown as { crypto?: { subtle?: SubtleCryptoLike } }).crypto
    ?.subtle;
  if (!subtle) throw new Error("crypto.subtle が使えない");
  return subtle;
}

/** JWKS を取ってくる関数。url を受け取り、JSON を返す（形は確かめる前）。 */
export type JwksFetcher = (url: string) => Promise<unknown>;

/** 既定の取得。globalThis.fetch で JSON を取る。テストでは使わない。 */
export const defaultJwksFetcher: JwksFetcher = async (url) => {
  const fetchFn = (
    globalThis as unknown as {
      fetch?: (
        u: string,
        init?: { signal?: unknown },
      ) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
    }
  ).fetch;
  if (!fetchFn) throw new Error("fetch が使えない");
  const abortSignal = (
    globalThis as unknown as { AbortSignal?: { timeout?: (ms: number) => unknown } }
  ).AbortSignal;
  const res = await fetchFn(url, { signal: abortSignal?.timeout?.(JWKS_FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error("JWKS を取れなかった");
  return res.json();
};

export interface SupabaseJwtVerifierOptions {
  /** 環境変数のうち SUPABASE_URL だけ。 */
  env: { SUPABASE_URL: string };
  /** 時計（ミリ秒）。Date.now と同じ形。 */
  now: () => number;
  /** JWKS の取得。省略すると defaultJwksFetcher。 */
  fetchJwks?: JwksFetcher;
  /** すでに持っている JWKS。あれば取得しない（テスト用）。 */
  jwks?: JwksLike;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** base64url を bytes に直す。形が違えば null。 */
function base64urlDecode(text: string): Uint8Array | null {
  if (!BASE64URL_PATTERN.test(text) || text.length % 4 === 1) return null;
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of text) {
    buffer = (buffer << 6) | ALPHABET.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
      buffer &= (1 << bits) - 1;
    }
  }
  return Uint8Array.from(out);
}

/** ASCII の文字列を bytes にする（署名の対象は ASCII だけ）。 */
function asciiBytes(text: string): Uint8Array {
  return Uint8Array.from(text, (ch) => ch.charCodeAt(0) & 0xff);
}

/** base64url の JSON を、オブジェクトとして読む。だめなら null。 */
function decodeJsonObject(text: string): Record<string, unknown> | null {
  const bytes = base64urlDecode(text);
  if (!bytes) return null;
  try {
    const escaped = Array.from(bytes, (b) => `%${b.toString(16).padStart(2, "0")}`).join("");
    const value: unknown = JSON.parse(decodeURIComponent(escaped));
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isJwks(value: unknown): value is JwksLike {
  return (
    typeof value === "object" && value !== null && Array.isArray((value as { keys?: unknown }).keys)
  );
}

/**
 * Supabase の JWT（ES256）を確かめる AccessTokenVerifier。
 * alg・kid・署名・exp・iss・aud・sub を確かめ、ひとつでも違えば null。
 */
export function createSupabaseJwtVerifier(
  options: SupabaseJwtVerifierOptions,
): AccessTokenVerifier {
  const baseUrl = options.env.SUPABASE_URL.replace(/\/+$/, "");
  const issuer = `${baseUrl}/auth/v1`;
  const jwksUrl = `${issuer}/.well-known/jwks.json`;
  const fetchJwks = options.fetchJwks ?? defaultJwksFetcher;

  let cache: { jwks: JwksLike; fetchedAt: number } | null = options.jwks
    ? { jwks: options.jwks, fetchedAt: Number.POSITIVE_INFINITY }
    : null;

  // 取りに行っている最中の Promise。同時に何人来ても、取りに行くのは 1 回にまとめる。
  // failed は、取得に失敗した（古い鍵を使った場合も含む）ことの印。待っている全員に伝わる。
  type Loaded = { jwks: JwksLike | null; failed: boolean };
  let inflight: Promise<Loaded> | null = null;

  function loadJwks(): Promise<Loaded> {
    const nowMs = options.now();
    if (cache && nowMs - cache.fetchedAt < JWKS_CACHE_TTL_MS) {
      return Promise.resolve({ jwks: cache.jwks, failed: false });
    }
    if (!inflight) {
      inflight = refreshJwks(nowMs).finally(() => {
        inflight = null;
      });
    }
    return inflight;
  }

  async function refreshJwks(nowMs: number): Promise<Loaded> {
    // 取得に失敗したときだけ使う古い鍵。上限を過ぎていたら使わない。
    const stale = (): Loaded => ({
      jwks: cache && nowMs - cache.fetchedAt <= JWKS_MAX_STALE_MS ? cache.jwks : null,
      failed: true,
    });
    try {
      const body = await fetchJwks(jwksUrl);
      if (!isJwks(body)) return stale();
      cache = { jwks: body, fetchedAt: nowMs };
      return { jwks: body, failed: false };
    } catch {
      // 例外の文は捨てる。失敗した、という印だけを返す。
      return stale();
    }
  }

  async function verifyToken(
    token: string,
    onFailure?: (reason: string) => void,
  ): Promise<{ userId: string } | null> {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [headerPart, payloadPart, signaturePart] = parts;
    if (!headerPart || !payloadPart || !signaturePart) return null;

    const header = decodeJsonObject(headerPart);
    if (!header || header.alg !== "ES256" || typeof header.kid !== "string") return null;
    const payload = decodeJsonObject(payloadPart);
    if (!payload) return null;
    const signature = base64urlDecode(signaturePart);
    if (!signature || signature.length !== 64) return null;

    const { jwks, failed } = await loadJwks();
    if (failed) onFailure?.("jwks_fetch_failed");
    const jwk = jwks?.keys.find((key) => key.kid === header.kid);
    if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256") return null;

    const subtle = getSubtle();
    const key = await subtle.importKey(
      "jwk",
      { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const valid = await subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      signature,
      asciiBytes(`${headerPart}.${payloadPart}`),
    );
    if (!valid) return null;

    const nowSeconds = Math.floor(options.now() / 1000);
    const { exp, nbf, iss, aud, sub } = payload;
    // Supabase の匿名サインインは、誰でも作れるのでログイン扱いにしない。
    if (payload.is_anonymous === true) return null;
    if (typeof exp !== "number" || !(exp > nowSeconds - CLOCK_SKEW_SECONDS)) return null;
    if (nbf !== undefined && (typeof nbf !== "number" || nbf > nowSeconds + CLOCK_SKEW_SECONDS)) {
      return null;
    }
    if (iss !== issuer) return null;
    const audOk =
      aud === EXPECTED_AUDIENCE || (Array.isArray(aud) && aud.includes(EXPECTED_AUDIENCE));
    if (!audOk) return null;
    if (typeof sub !== "string" || !UUID_PATTERN.test(sub)) return null;
    // login は claims から取らない（user_metadata は本人が書き換えられる）。userId（sub）だけ返す。
    return { userId: sub };
  }

  return {
    async verify(token, hooks) {
      try {
        return await verifyToken(token, hooks?.onFailure);
      } catch {
        return null;
      }
    },
  };
}
