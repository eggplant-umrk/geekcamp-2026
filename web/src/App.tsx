import { useSyncExternalStore } from "react";
import { Curtain } from "./components/Curtain";
import { DarkLayout } from "./components/DarkLayout";
import { LogoutLink } from "./components/LogoutLink";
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
  // shortLabel は、幅の狭い画面でヘッダーを 1 行に収めるための短い名前。
  { hash: "#/notebook", label: "話せるネタ帳", shortLabel: "ネタ帳", element: <NotebookPage /> },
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
    <>
      {/* 黒い帯は画面の端まで。中身の左右は、下の本文の幅にそろえる。 */}
      <header className="bg-foreground text-background">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
          <a href="#/" className="-my-3 py-3 text-base font-black tracking-tight sm:text-xl">
            nobishiro<span className="text-signal">.</span>
          </a>
          <nav aria-label="画面の切り替え" className="flex gap-3 text-xs sm:gap-6 sm:text-sm">
            {pages.map((page, index) => {
              const active = page.hash === current.hash;
              return (
                <a
                  key={page.hash}
                  href={page.hash}
                  aria-current={active ? "page" : undefined}
                  className={`-my-3 flex items-baseline gap-1 py-3 whitespace-nowrap transition-colors ${
                    active
                      ? "font-bold text-background"
                      : "text-background/55 hover:text-background"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`text-[0.625rem] tabular-nums ${active ? "text-signal" : ""}`}
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span
                    className={`border-b-2 pb-0.5 ${active ? "border-signal" : "border-transparent"}`}
                  >
                    {"shortLabel" in page ? (
                      <>
                        <span className="sm:hidden">{page.shortLabel}</span>
                        <span className="hidden sm:inline">{page.label}</span>
                      </>
                    ) : (
                      page.label
                    )}
                  </span>
                </a>
              );
            })}
          </nav>
          <LogoutLink className="text-background/55 hover:text-background" />
        </div>
      </header>
      {/* 診断の結果は「Lv」を 24px 上へ寄せるので、帯に重ならないように上の余白を広くとる。 */}
      <div className="mx-auto max-w-3xl px-4 pt-10 pb-4">
        <main>{current.element}</main>
      </div>
      <Curtain />
    </>
  );
}
