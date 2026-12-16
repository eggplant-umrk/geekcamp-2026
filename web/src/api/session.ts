// ログインのトークンと 401 のときの関数を、画面の側から登録する所。
// main.tsx はここだけを読む。client.ts（Zod の形の確かめを含む）を、はじめの画面の JS に入れないため。

/** ログインのトークンを返す関数。取り方は画面の担当が決める。無ければ null。 */
export type AccessTokenProvider = () => string | null | Promise<string | null>;

// ログインのトークンの取り方は、画面の担当が setAccessTokenProvider で渡す（取り方はここでは決めない）。
let accessTokenProvider: AccessTokenProvider | undefined;

/** ログインのトークンを返す関数を登録する。api のときだけ使われる（mock・demo は使わない）。 */
export function setAccessTokenProvider(provider: AccessTokenProvider | undefined): void {
  accessTokenProvider = provider;
}

/** 登録されたトークンを返す。登録が無ければ null。 */
export function currentAccessToken(): ReturnType<AccessTokenProvider> {
  return accessTokenProvider ? accessTokenProvider() : null;
}

// 401（ログインが無い・切れた）のときに呼ぶ関数。画面側が、古いトークンを捨てるために渡す。
let unauthorizedHandler: (() => void) | undefined;

/** 401 を受け取ったときに呼ぶ関数を登録する。 */
export function setUnauthorizedHandler(handler: (() => void) | undefined): void {
  unauthorizedHandler = handler;
}

/** 401 を受け取ったことを知らせる。 */
export function notifyUnauthorized(): void {
  unauthorizedHandler?.();
}
