// 利用者の決め方の口。ログインはまだ無い。
// 今夜の実装は、デバッグ用のヘッダーか、見本の利用者を使う。

/** 利用者の決定に要る分だけのリクエスト（標準の Request が入る）。 */
export interface RequestLike {
  headers: { get(name: string): string | null };
}

/** リクエストから、いまの利用者の ID を返す口。 */
export interface AuthPort {
  getUserId(request: RequestLike): string | Promise<string>;
}

/** デバッグ用のヘッダーの名前。 */
export const DEBUG_USER_HEADER = "X-Debug-User-Id";

/**
 * ログインがまだ無いので、X-Debug-User-Id があればその値、無ければ defaultUserId を使う。
 * 本物のログイン（Supabase Auth など）ができたら、この実装を置き換える。
 */
export function createDebugAuth(defaultUserId: string): AuthPort {
  return {
    getUserId(request) {
      const header = request.headers.get(DEBUG_USER_HEADER)?.trim();
      return header ? header : defaultUserId;
    },
  };
}
