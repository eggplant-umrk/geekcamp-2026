import { lazy, Suspense, useSyncExternalStore } from "react";
import { Curtain } from "./components/Curtain";
import { DarkLayout } from "./components/DarkLayout";
import { LogoutLink } from "./components/LogoutLink";
import { StartPage } from "./pages/StartPage";

// はじめの画面のほかは、別のファイルに分けて読み込む（最初に読む JS を減らす）。
// 画面を移るときに待たないよう、このファイルを読んだ時点で先読みを始める（下の preloadPages）。
// #/diagnosis などを直接開いたときも、React の準備と同時に読み込みが始まり、空白の時間が短くなる。
const loadDiagnosis = () => import("./pages/DiagnosisPage");
const loadNotebook = () => import("./pages/NotebookPage");
const loadQuestions = () => import("./pages/QuestionsPage");
const loadWaiting = () => import("./pages/WaitingPreviewPage");
const DiagnosisPage = lazy(() => loadDiagnosis().then((m) => ({ default: m.DiagnosisPage })));
const NotebookPage = lazy(() => loadNotebook().then((m) => ({ default: m.NotebookPage })));
const QuestionsPage = lazy(() => loadQuestions().then((m) => ({ default: m.QuestionsPage })));
const WaitingPreviewPage = lazy(() =>
  loadWaiting().then((m) => ({ default: m.WaitingPreviewPage })),
);

/** 分けた画面を、先に読み込んでおく。失敗しても、開いたときに読み直すので、ここでは何もしない。 */
function preloadPages(): void {
  for (const load of [loadDiagnosis, loadNotebook, loadQuestions, loadWaiting]) {
    load().catch(() => {});
  }
}
preloadPages();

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
  if (!current) {
    return (
      <DarkLayout>
        <Suspense fallback={null}>{darkPages[hash] ?? darkPages["#/"]}</Suspense>
      </DarkLayout>
    );
  }

  return (
    <>
      {/* 黒い帯は画面の端まで。中身の左右は、下の本文の幅にそろえる。 */}
      <header className="relative z-10 bg-foreground text-background">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
          <a href="#/" className="-my-3 flex items-center py-3">
            <img
              src="/logo-horizontal-paper.svg"
              alt="ノビシロ"
              width={634.58}
              height={132.12}
              className="h-7 w-auto sm:h-8"
            />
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
                    className={`text-xs tabular-nums ${active ? "text-signal" : ""}`}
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
          {/* 押せる高さは 44px にし、帯の高さは変えない（ナビと同じく -my-3 で打ち消す）。 */}
          <LogoutLink className="-my-3 min-h-11 text-background/55 hover:text-background" />
        </div>
      </header>
      {/* 診断の結果は「Lv」の箱を帯の下のふちまで 40px 上へ寄せる（帯は relative z-10 で手前）。上の余白は 40px。 */}
      <div className="mx-auto max-w-3xl px-4 pt-10 pb-4">
        <main>
          <Suspense fallback={null}>{current.element}</Suspense>
        </main>
      </div>
      <Curtain />
    </>
  );
}
