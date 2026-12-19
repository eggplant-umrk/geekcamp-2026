import type { SavedPraise } from "@next-commit/shared";
import { type CSSProperties, useState } from "react";
import { useNotebook } from "@/api";
import { Backdrop } from "@/components/Backdrop";
import { CopyButton } from "@/components/CopyButton";
import { Exhibition, Spotlight, Wall } from "@/components/Exhibition";
import { RecoverAction } from "@/components/RecoverAction";
import { Reveal } from "@/components/Reveal";
import { evidenceLabel, evidenceUrl, kindLabels } from "@/lib/evidence";
import { type NotebookView, readView, writeView } from "@/lib/exhibit";
import {
  countByKind,
  EVIDENCE_KINDS,
  isNewPraise,
  type KindFilter,
  matchesKind,
} from "@/lib/notebook";

const lineButton =
  "inline-flex min-h-11 items-center justify-center rounded-sm border border-foreground/60 px-4 text-sm font-bold transition-colors hover:bg-foreground/5";

/** カードの傾きと上下のずれ。並び順で繰り返す。 */
const TILTS = [
  { tilt: "-1.5deg", shift: "0px" },
  { tilt: "1deg", shift: "14px" },
  { tilt: "-1deg", shift: "6px" },
  { tilt: "2deg", shift: "-4px" },
];

/** ほめ言葉 1 つのカード。 */
function PraiseCard({ saved, number, now }: { saved: SavedPraise; number: number; now: number }) {
  const { tilt, shift } = TILTS[(number - 1) % TILTS.length] ?? { tilt: "0deg", shift: "0px" };
  return (
    <Reveal as="li" className="flex">
      <article
        className="pinned flex w-full flex-col gap-4 rounded-sm border border-foreground/10 bg-white p-5 shadow-sm"
        style={{ "--tilt": tilt, "--shift": shift } as CSSProperties}
      >
        <div className="flex items-baseline justify-between">
          <span className="text-2xl font-black tracking-tighter text-signal tabular-nums">
            {String(number).padStart(2, "0")}
          </span>
          {isNewPraise(saved.savedAt, now) && (
            <span className="rounded-sm bg-signal px-2 py-0.5 text-xs font-black tracking-widest text-white">
              NEW
            </span>
          )}
        </div>
        <p className="text-lg leading-snug font-black text-pretty">{saved.praise.text}</p>
        <ul className="flex flex-col gap-2 text-xs text-muted-foreground">
          {saved.evidences.map((evidence) => {
            const url = evidenceUrl(evidence);
            return (
              <li key={evidence.id} className="flex items-start gap-2">
                <span className="shrink-0 rounded-full border border-foreground/30 px-2 py-0.5 text-foreground">
                  {kindLabels[evidence.kind]}
                </span>
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="-my-3.5 inline-block min-h-11 min-w-11 py-4 break-all underline"
                  >
                    {evidenceLabel(evidence)}
                  </a>
                ) : (
                  <span className="py-0.5">{evidenceLabel(evidence)}</span>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-auto flex flex-col gap-3 border-t border-foreground/10 pt-3">
          <p className="text-xs text-muted-foreground">
            {new Date(saved.savedAt).toLocaleDateString("ja-JP")} に保存
          </p>
          <div className="flex items-center gap-3">
            <CopyButton saved={saved} className={lineButton} messageClassName="text-xs font-bold" />
          </div>
        </div>
      </article>
    </Reveal>
  );
}

const VIEWS: { view: NotebookView; label: string }[] = [
  { view: "exhibit", label: "展示で見る" },
  { view: "list", label: "一覧で見る" },
];

function readStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 話せるネタ帳。保存した数と、展示（1 点ずつ）か一覧（根拠で絞れるカード）。 */
export function NotebookPage() {
  const { data: notebook, isPending, error, refetch } = useNotebook();
  const [filter, setFilter] = useState<KindFilter>("all");
  const [now] = useState(() => Date.now());
  const [view, setView] = useState<NotebookView>(() => readView(readStorage()));

  function choose(next: NotebookView) {
    setView(next);
    writeView(readStorage(), next);
  }

  if (isPending) {
    return (
      <p className="py-16 text-center text-xs font-bold tracking-[0.3em] text-muted-foreground">
        読み込み中…
      </p>
    );
  }
  // エラーの色は、お祝いの赤と分けて、黒い線の枠にする。
  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-4 rounded-sm border-2 border-foreground bg-white p-6"
      >
        <p className="font-bold">ネタ帳を取れませんでした：{error.message}</p>
        <RecoverAction error={error} onRetry={() => refetch()} className={lineButton} />
      </div>
    );
  }

  const list = notebook.savedPraises;

  return (
    <section className="flex flex-col gap-6">
      <Backdrop />
      <h1 className="sr-only">話せるネタ帳</h1>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-end gap-4">
          {/* 低い窓でも展示と操作が入るように、数字は画面の高さにも合わせる。 */}
          <p className="text-[min(30vw,18vh,12rem)] leading-[0.8] font-black tracking-tighter tabular-nums">
            {String(list.length).padStart(2, "0")}
          </p>
          <div className="flex flex-col">
            <p className="text-xl font-black tracking-tight text-signal">EXHIBITS</p>
            <p className="text-sm font-black">話せるネタ帳</p>
          </div>
        </div>
        <fieldset className="flex rounded-sm border-2 border-foreground">
          <legend className="sr-only">見方を選ぶ</legend>
          {VIEWS.map((item) => (
            <button
              key={item.view}
              type="button"
              aria-pressed={view === item.view}
              onClick={() => choose(item.view)}
              className="min-h-11 px-4 text-sm font-bold transition-colors aria-pressed:bg-foreground aria-pressed:text-background"
            >
              {item.label}
            </button>
          ))}
        </fieldset>
      </div>

      {list.length === 0 ? (
        // まだ何も無いときは、空の額縁 1 つに光を当てる。
        <div className="relative left-1/2 flex w-screen -translate-x-1/2 flex-col items-center gap-5 px-4 pt-8 pb-10 text-center">
          <Wall />
          <Spotlight />
          <div
            aria-hidden="true"
            className="relative h-40 w-56 border-[10px] border-foreground bg-white shadow-[0_18px_40px_rgb(22_22_22/0.22)]"
          />
          <p className="relative text-base font-black text-balance">
            <span className="block">まだ展示はありません。</span>
            <span className="block">診断で、ほめられた点を見つけよう</span>
          </p>
          <a href="#/diagnosis" className={`relative bg-background ${lineButton}`}>
            診断結果へ行く
          </a>
        </div>
      ) : view === "exhibit" ? (
        <Exhibition list={list} now={now} />
      ) : (
        <>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">根拠の種類で絞る</legend>
            {(["all", ...EVIDENCE_KINDS] as KindFilter[]).map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={filter === kind}
                onClick={() => setFilter(kind)}
                className="inline-flex min-h-11 items-center rounded-full border border-foreground/50 px-4 text-sm font-bold transition-colors hover:border-foreground aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"
              >
                {kind === "all" ? "すべて" : kindLabels[kind]}{" "}
                <span className="tabular-nums">{countByKind(list, kind)}</span>
              </button>
            ))}
          </fieldset>
          {countByKind(list, filter) === 0 ? (
            <p className="text-sm text-muted-foreground">この種類の根拠があるネタは、まだ 0 件。</p>
          ) : (
            <ul className="grid gap-x-6 gap-y-8 pb-6 sm:grid-cols-2">
              {list.map((saved, index) =>
                matchesKind(saved, filter) ? (
                  // 番号は、絞り込んでも変わらないように、全体の中の順番にする。
                  <PraiseCard key={saved.id} saved={saved} number={index + 1} now={now} />
                ) : null,
              )}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
