import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { apiMode } from "./api/mode";
import "./index.css";

/** 開発中で、取得先が mock のときだけ、MSW を動かして見本を返す。build したものには入らない。 */
async function startMocks(): Promise<void> {
  if (!import.meta.env.DEV || apiMode !== "mock") return;
  const { worker } = await import("./mocks/browser");
  await worker.start({ onUnhandledFrame: "bypass" });
}

const queryClient = new QueryClient();

const root = document.getElementById("root");
if (!root) throw new Error("index.html に #root が無い");

startMocks().then(() => {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
});
