import { useSyncExternalStore } from "react";
import { Curtain } from "./components/Curtain";
import { DarkLayout } from "./components/DarkLayout";
import { DiagnosisPage } from "./pages/DiagnosisPage";
import { NotebookPage } from "./pages/NotebookPage";
import { QuestionsPage } from "./pages/QuestionsPage";
import { StartPage } from "./pages/StartPage";
import { WaitingPreviewPage } from "./pages/WaitingPreviewPage";

// 画面の切り替えは、URL の # の後ろで行う（ルーターのパッケージは入れていない）。
// 暗い画面（入口・質問・待ち時間の見本）。移動リンクは出さない。
const darkPages: Record<string, React.ReactNode> = {
  "#/": <StartPage />,
  "#/questions": <QuestionsPage />,
  "#/waiting": <WaitingPreviewPage />,
};

const pages = [
  { hash: "#/", label: "はじめ", element: null },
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
  // 暗い画面を先に見る。知らない # は、はじめの画面にする。
  const current = darkPages[hash] ? undefined : pages.find((page) => page.hash === hash);
  if (!current) return <DarkLayout>{darkPages[hash] ?? darkPages["#/"]}</DarkLayout>;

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
      <Curtain />
    </div>
  );
}
