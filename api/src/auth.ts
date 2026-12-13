// 利用者の決め方の口。ログインはまだ無い。
// デバッグ用のヘッダーは手元とテストだけ。本番の入り口は見本の利用者に固定する。

/** 利用者の決定に要る分だけのリクエスト（標準の Request が入る）。 */
export interface RequestLike {
  headers: { get(name: string): string | null };
}

/** ログインした利用者。githubLogin は、本物のログインが GitHub のログイン名を持っているときだけ入る。 */
export interface AuthUser {
  userId: string;
  githubLogin?: string;
}

/** リクエストから、いまの利用者（ID と、分かれば GitHub のログイン名）を返す口。 */
export interface AuthPort {
  getUser(request: RequestLike): AuthUser | Promise<AuthUser>;
}

/** デバッグ用のヘッダーの名前。 */
export const DEBUG_USER_HEADER = "X-Debug-User-Id";

/**
 * ログインがまだ無いので、X-Debug-User-Id があればその値、無ければ defaultUserId を使う。
 * 本物のログイン（Supabase Auth など）ができたら、この実装を置き換える。
 */
export function createDebugAuth(defaultUserId: string): AuthPort {
  return {
    getUser(request) {
      const header = request.headers.get(DEBUG_USER_HEADER)?.trim();
      return { userId: header ? header : defaultUserId };
    },
  };
}

/**
 * ヘッダーを見ずに、決まった利用者を返す。本番（デプロイする入り口）で使う。
 * X-Debug-User-Id が付いていても無視する。
 */
export function createFixedUserAuth(defaultUserId: string): AuthPort {
  return {
    getUser() {
      return { userId: defaultUserId };
    },
  };
}

/** ログインが要るときに投げる。app.ts の onError が 401 `unauthorized` にする。 */
export class UnauthorizedError extends Error {
  constructor(message = "ログインが要る") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

/**
 * アクセストークン（Supabase Auth の JWT）を確かめる口。
 * 通れば利用者の ID（と、分かれば GitHub のログイン名）、だめなら null を返す。
 * 本物は Supabase の JWKS で ES256 を Web Crypto で確かめる予定。新しいパッケージは入れない。
 */
export interface AccessTokenVerifier {
  verify(token: string): Promise<{ userId: string; githubLogin?: string } | null>;
}

/**
 * 偽物の確かめ。決めた文字列のトークンだけ、決めた userId を返す。
 * テストと手元だけで使う。本番の道では使わない。
 * tokens は「トークン → userId（UUID）」。GitHub のログイン名も持たせるときは { userId, githubLogin }。
 */
export function createFakeAccessTokenVerifier(
  tokens: Record<string, string | { userId: string; githubLogin?: string }>,
): AccessTokenVerifier {
  return {
    async verify(token) {
      if (!Object.prototype.hasOwnProperty.call(tokens, token)) return null;
      const entry = tokens[token];
      if (!entry) return null;
      if (typeof entry === "string") return { userId: entry };
      return entry.userId ? entry : null;
    },
  };
}

/**
 * `Authorization: Bearer <token>` を読み、確かめに通れば userId（と githubLogin）を返す。
 * ヘッダーが無い・形が違う・確かめに落ちたら UnauthorizedError を投げる。
 * X-Debug-User-Id は見ない。
 */
export function createBearerAuth(verifier: AccessTokenVerifier): AuthPort {
  return {
    async getUser(request) {
      const header = request.headers.get("Authorization");
      const match = header ? /^Bearer +(\S+)$/i.exec(header.trim()) : null;
      const token = match?.[1];
      if (!token) throw new UnauthorizedError();
      const verified = await verifier.verify(token);
      if (!verified) throw new UnauthorizedError();
      return verified.githubLogin
        ? { userId: verified.userId, githubLogin: verified.githubLogin }
        : { userId: verified.userId };
    },
  };
}
