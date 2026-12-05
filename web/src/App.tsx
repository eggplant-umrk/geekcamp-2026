import { useSyncExternalStore } from "react";
import { DiagnosisPage } from "./pages/DiagnosisPage";
import { NotebookPage } from "./pages/NotebookPage";
import { StartPage } from "./pages/StartPage";

// 画面の切り替えは、URL の # の後ろで行う（ルーターのパッケージは入れていない）。
const pages = [
  { hash: "#/", label: "はじめ", element: <StartPage /> },
  { hash: "#/diagnosis", label: "診断の結果", element: <DiagnosisPage /> },
  { hash: "#/notebook", label: "話せるネタ帳", element: <NotebookPage /> },
] as const;

function subscribeToHash(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function useHash(): string {
  return useSyncExternalStore(subscribeToHash, () => window.location.hash || "#/");
}

export function App() {
  const hash = useHash();
  const current = pages.find((page) => page.hash === hash) ?? pages[0];

  return (
    <div className="mx-auto max-w-3xl p-4">
      <header className="mb-6 flex items-center justify-between border-b pb-3">
        <a href="#/" className="text-lg font-bold">
          ノビシロ
        </a>
        <nav className="flex gap-4 text-sm">
          {pages.map((page) => (
            <a
              key={page.hash}
              href={page.hash}
              className={page.hash === current.hash ? "font-bold underline" : "underline"}
            >
              {page.label}
            </a>
          ))}
        </nav>
      </header>
      <main>{current.element}</main>
    </div>
  );
}
