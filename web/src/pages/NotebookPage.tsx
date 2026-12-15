import type { SavedPraise } from "@next-commit/shared";
import { type CSSProperties, useEffect, useState } from "react";
import { useNotebook } from "@/api";
import { Backdrop } from "@/components/Backdrop";
import { Reveal } from "@/components/Reveal";
import { evidenceUrl, kindLabels } from "@/lib/evidence";
import {
  countByKind,
  EVIDENCE_KINDS,
  isNewPraise,
  type KindFilter,
  matchesKind,
  praiseCopyText,
} from "@/lib/notebook";

const lineButton =
  "rounded-sm border border-foreground/60 px-4 py-2 text-sm font-bold transition-colors hover:bg-foreground/5";

/** カードの傾きと上下のずれ。並び順で繰り返す。 */
const TILTS = [
  { tilt: "-1.5deg", shift: "0px" },
  { tilt: "1deg", shift: "14px" },
  { tilt: "-1deg", shift: "6px" },
  { tilt: "2deg", shift: "-4px" },
];

const COPIED_MS = 2000;

/** 「文をコピー」ボタン。結果を短く出す。 */
function CopyButton({ saved }: { saved: SavedPraise }) {
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), COPIED_MS);
    return () => clearTimeout(timer);
  }, [message]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(praiseCopyText(saved));
      setMessage("コピーしました");
    } catch {
      setMessage("コピーできませんでした");
    }
  }

  return (
    <div className="flex items-center gap-3">
      <button type="button" className={lineButton} onClick={copy}>
        文をコピー
      </button>
      <span aria-live="polite" className="text-xs font-bold">
        {message}
      </span>
    </div>
  );
}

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
        <p className="text-lg leading-snug font-black">{saved.praise.text}</p>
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
                    className="py-0.5 break-all underline"
                  >
                    {evidence.title}
                  </a>
                ) : (
                  <span className="py-0.5">{evidence.title}</span>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-auto flex flex-col gap-3 border-t border-foreground/10 pt-3">
          <p className="text-xs text-muted-foreground">
            {new Date(saved.savedAt).toLocaleDateString("ja-JP")} に保存
          </p>
          <CopyButton saved={saved} />
        </div>
      </article>
    </Reveal>
  );
}

/** 話せるネタ帳。保存した数、根拠の種類での絞り込み、壁に貼ったようなカード。 */
export function NotebookPage() {
  const { data: notebook, isPending, error, refetch } = useNotebook();
  const [filter, setFilter] = useState<KindFilter>("all");
  const [now] = useState(() => Date.now());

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
        <button type="button" className={lineButton} onClick={() => refetch()}>
          もう一度
        </button>
      </div>
    );
  }

  const list = notebook.savedPraises;

  return (
    <section className="flex flex-col gap-10">
      <Backdrop />
      <h1 className="sr-only">話せるネタ帳</h1>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <p className="text-[min(40vw,15rem)] leading-[0.8] font-black tracking-tighter tabular-nums">
          {String(list.length).padStart(2, "0")}
        </p>
        <div className="flex flex-col gap-1">
          <p className="text-3xl font-black tracking-tight text-signal">STOCKS</p>
          <p className="text-xl font-black">話せるネタ</p>
          <p className="text-sm text-muted-foreground">面接で、根拠つきで話せること</p>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="flex flex-col items-start gap-4 border-t-2 border-signal pt-6">
          <p className="text-xl font-black">診断して、ほめられた点を保存しよう</p>
          <p className="text-sm text-muted-foreground">
            診断の結果の「ネタ帳に保存」を押すと、ここに貼られていきます。
          </p>
          <a href="#/diagnosis" className={lineButton}>
            診断結果へ行く
          </a>
        </div>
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
                className="rounded-full border border-foreground/50 px-4 py-1.5 text-sm font-bold transition-colors hover:border-foreground aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"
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
