import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { apiMode } from "./api/mode";
import { setAccessTokenProvider, setUnauthorizedHandler } from "./api/session";
import { completeLogin, signOut, tokenStore, watchSessionEnd } from "./auth";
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
  setAccessTokenProvider(() => tokenStore.get());
  // 401 は、古いトークンを捨てる。捨てたあとの動きは下の watchSessionEnd が行う。
  setUnauthorizedHandler(signOut);
  // ログアウト・401・期限切れでログインが終わったら、取っておいた結果を消して、はじめへ戻す。
  watchSessionEnd(tokenStore, () => {
    queryClient.clear();
    clearDraft();
    if (window.location.hash && window.location.hash !== "#/") window.location.hash = "#/";
  });
  await completeLogin();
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
