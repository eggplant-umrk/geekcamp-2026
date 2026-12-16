import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { apiMode } from "./api/mode";
import { setAccessTokenProvider, setUnauthorizedHandler } from "./api/session";
import {
  completeLogin,
  ensureSession,
  expireSession,
  getAccessToken,
  tokenStore,
  watchSessionEnd,
} from "./auth";
import { clearDraft } from "./lib/questionDraft";
import "./index.css";

/** 開発中で、取得先が mock のときだけ、MSW を動かして見本を返す。build したものには入らない。 */
async function startMocks(): Promise<void> {
  if (!import.meta.env.DEV || apiMode !== "mock") return;
  const { worker } = await import("./mocks/browser");
  await worker.start({ onUnhandledFrame: "bypass" });
}

const queryClient = new QueryClient();

/** 本物のモードのときだけ、ログインのトークンを client に渡し、戻ってきた URL を処理する。 */
async function startAuth(): Promise<void> {
  if (apiMode !== "api") return;
  // 切れそうなら延ばしてから付ける（時間をおいて開き直しても、診断するときに切れていないように）。
  setAccessTokenProvider(() => getAccessToken());
  // 401 は、古いトークンを捨てる（切れたものとして、はじめの画面で一言出す）。捨てたあとの動きは下の watchSessionEnd が行う。
  setUnauthorizedHandler(expireSession);
  // ログアウト・401・期限切れでログインが終わったら、取っておいた結果を消して、はじめへ戻す。
  watchSessionEnd(tokenStore, () => {
    queryClient.clear();
    clearDraft();
    if (window.location.hash && window.location.hash !== "#/") window.location.hash = "#/";
  });
  await completeLogin();
  // 質問の画面に入るときと、タブに戻ってきたときに、ログインが続いているかを確かめる（切れそうなら延ばす）。
  // 延ばせなければ、答えを書き始める前に、はじめの画面へ戻して知らせる。
  const checkOnQuestions = () => {
    if (!window.location.hash.startsWith("#/questions")) return;
    void ensureSession().then((ok) => {
      if (!ok && window.location.hash.startsWith("#/questions")) window.location.hash = "#/";
    });
  };
  window.addEventListener("hashchange", checkOnQuestions);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && tokenStore.has()) void ensureSession();
  });
  checkOnQuestions();
}

const root = document.getElementById("root");
if (!root) throw new Error("index.html に #root が無い");

Promise.all([startMocks(), startAuth()]).then(() => {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
});
