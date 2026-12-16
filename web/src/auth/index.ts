import { authConfig } from "./config";
import {
  beginLogin,
  type CompleteResult,
  completeLoginFromUrl,
  createTokenStore,
  type StorageLike,
} from "./supabaseAuth";

// 画面が使う入口。本物のモード（api）のときだけ、main.tsx が起動時に使う。

/** sessionStorage（タブを閉じると消える）。使えない環境では null。 */
function sessionStorageOrNull(): StorageLike | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** 今のトークンの入れ物。 */
export const tokenStore = createTokenStore(sessionStorageOrNull(), nowSeconds);

/** ログインしているか（期限が切れていれば false）。 */
export const isSignedIn = (): boolean => tokenStore.has();

/** GitHub ログインへ進む。設定が足りなければ決まった文の Error を投げる。 */
export async function startGithubLogin(): Promise<void> {
  const url = await beginLogin({
    config: authConfig,
    location: window.location,
    storage: sessionStorageOrNull(),
  });
  window.location.assign(url);
}

let lastResult: CompleteResult = "none";

/** 戻ってきたログインが失敗だったか（はじめの画面で一言出すために使う）。 */
export const loginFailed = (): boolean => lastResult === "failed";

/** 起動時に、戻ってきた URL を処理する。 */
export async function completeLogin(): Promise<CompleteResult> {
  lastResult = await completeLoginFromUrl({
    config: authConfig,
    location: window.location,
    history: window.history,
    storage: sessionStorageOrNull(),
    store: tokenStore,
    fetchImpl: (input, init) => fetch(input, init),
    nowSeconds,
  });
  return lastResult;
}

/** ログアウト。トークンを捨てる。 */
export const signOut = (): void => tokenStore.clear();

export { decideLoginAction, LOGIN_FAILED_MESSAGE, watchSessionEnd } from "./supabaseAuth";
