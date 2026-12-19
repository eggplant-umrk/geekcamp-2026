import { authConfig } from "./config";
import {
  beginLogin,
  type CompleteResult,
  completeLoginFromUrl,
  createTokenStore,
  getTokenMarkingExpiry,
  refreshSession,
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
  if (lastResult === "signed-in") expired = false;
  return lastResult;
}

/** ログインが、本人のログアウトではなく、切れて終わったか（はじめの画面で一言出すために使う）。 */
let expired = false;

/** ログインが切れて終わったか。 */
export const sessionExpired = (): boolean => expired;

/**
 * API に付けるトークン。切れそうなら延ばしてから返す。延ばせなければ null（ログインが終わる）。
 */
export async function getAccessToken(): Promise<string | null> {
  const config = authConfig;
  if (!config) return tokenStore.get();
  // 期限が切れていても、ログインの記録があれば「切れた」と知らせる（印は、捨てる通知より先に立てる）。
  return getTokenMarkingExpiry(
    tokenStore,
    (refreshToken) =>
      refreshSession(config, refreshToken, (input, init) => fetch(input, init), nowSeconds()),
    (value) => {
      expired = value;
    },
  );
}

/** ログインが続いているかを確かめる（切れそうなら延ばす）。質問の画面に入るときなどに使う。 */
export async function ensureSession(): Promise<boolean> {
  return (await getAccessToken()) !== null;
}

/** ログアウト。トークンを捨てる。 */
export const signOut = (): void => {
  expired = false;
  tokenStore.clear();
};

/**
 * 401 を受け取ったとき。トークンは、あってもなくても捨てる。
 * 「切れた」の印は、ログインの記録があったときだけ立てる（一度もログインしていない人には出さない）。
 * 期限が切れても記録は残るので、exists（記録があるか）を基準にする。
 */
export const expireSession = (): void => {
  if (tokenStore.exists()) expired = true;
  tokenStore.clear();
};

export {
  decideLoginAction,
  LOGIN_FAILED_MESSAGE,
  startButtonLabel,
  watchSessionEnd,
} from "./supabaseAuth";
