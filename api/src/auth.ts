import { reportFailure } from "./failure-log";

// 利用者の決め方の口。ログインはまだ無い。
// デバッグ用のヘッダーは手元とテストだけ。本番の入り口は見本の利用者に固定する。

/** 利用者の決定に要る分だけのリクエスト（標準の Request が入る）。 */
export interface RequestLike {
  headers: { get(name: string): string | null };
}

/** ログインした利用者。GitHub の login はトークンから取らない（auth/github-login.ts で引く）。 */
export interface AuthUser {
  userId: string;
}

/** リクエストから、いまの利用者を返す口。 */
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
 * 通れば利用者の ID、だめなら null を返す。
 * 本物は Supabase の JWKS で ES256 を Web Crypto で確かめる予定。新しいパッケージは入れない。
 */
export interface AccessTokenVerifier {
  /**
   * hooks.onFailure：確かめの途中で鍵を取れなかったときなどに、理由の種類（failure-log.ts）を受け取る口。
   * トークンの中身は渡さない。
   */
  verify(
    token: string,
    hooks?: { onFailure?: (reason: string) => void },
  ): Promise<{ userId: string } | null>;
}

/**
 * 偽物の確かめ。決めた文字列のトークンだけ、決めた userId を返す。
 * テストと手元だけで使う。本番の道では使わない。
 * tokens は「トークン → userId（UUID）」。
 */
export function createFakeAccessTokenVerifier(tokens: Record<string, string>): AccessTokenVerifier {
  return {
    async verify(token) {
      if (!Object.prototype.hasOwnProperty.call(tokens, token)) return null;
      const userId = tokens[token];
      return userId ? { userId } : null;
    },
  };
}

/**
 * `Authorization: Bearer <token>` を読み、確かめに通れば userIdを返す。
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
      const verified = await verifier.verify(token, {
        onFailure: (reason) => reportFailure(request, reason),
      });
      if (!verified) throw new UnauthorizedError();
      return { userId: verified.userId };
    },
  };
}
