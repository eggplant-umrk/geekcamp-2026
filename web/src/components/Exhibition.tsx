import type { SavedPraise } from "@next-commit/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { evidenceLabel, evidenceUrl, kindLabels } from "@/lib/evidence";
import { clampIndex, nearestIndex } from "@/lib/exhibit";
import { isNewPraise } from "@/lib/notebook";

/** ボタンで動かしている間、途中の位置で番号を戻さない時間。 */
const MOVING_MS = 700;
/** ホイールで 1 点動いたあと、次を受け付けない時間。 */
const WHEEL_LOCK_MS = 450;
/** この量だけホイールが回ったら、1 点動かす。 */
const WHEEL_STEP = 40;

/** 画面の端から端まで広げる（本文の幅より外にも、隣の作品を見せる）。 */
const fullWidth = "relative left-1/2 w-screen -translate-x-1/2";

const controlButton =
  "flex size-11 items-center justify-center rounded-sm border-2 border-foreground text-lg font-black transition-colors hover:bg-foreground hover:text-background";

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 光が分かるように、少しだけ暗くした壁。 */
export function Wall() {
  return <div aria-hidden="true" className="spot-wall pointer-events-none absolute inset-0" />;
}

/** 上からの光の筋と、床の光だまり。 */
export function Spotlight() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="spot-beam absolute inset-x-0 top-0 mx-auto h-full w-[min(100vw,34rem)]" />
      <div className="spot-pool absolute inset-x-0 bottom-0 mx-auto h-24 w-[min(96vw,30rem)]" />
    </div>
  );
}

/** 作品 1 つ。太い黒の額縁の中にほめ言葉、下に札（根拠と保存した日）。 */
function Work({
  saved,
  number,
  now,
  active,
}: {
  saved: SavedPraise;
  number: number;
  now: number;
  active: boolean;
}) {
  return (
    <li
      aria-current={active ? "true" : undefined}
      className={`work flex w-(--work) shrink-0 snap-center snap-always flex-col gap-4 ${
        active ? "" : "scale-[0.88] opacity-45"
      }`}
    >
      <div
        className={`flex min-h-52 flex-col gap-4 border-[10px] border-foreground bg-white p-5 ${
          active ? "shadow-[0_18px_40px_rgb(22_22_22/0.22)]" : ""
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-sm font-black tracking-widest text-signal-text tabular-nums">
            No.{String(number).padStart(2, "0")}
          </span>
          {isNewPraise(saved.savedAt, now) && (
            <span className="rounded-sm bg-signal px-2 py-0.5 text-xs font-black tracking-widest text-white">
              NEW
            </span>
          )}
        </div>
        <p className="my-auto text-lg leading-snug font-black sm:text-xl text-pretty">
          {saved.praise.text}
        </p>
      </div>
      <div className="mx-auto flex w-[88%] flex-col gap-1 border-t border-foreground/40 pt-2 text-center text-xs">
        {saved.evidences.map((evidence) => {
          const url = evidenceUrl(evidence);
          return (
            <p key={evidence.id} className="break-all">
              <span className="font-bold">{kindLabels[evidence.kind]}</span>「
              {url ? (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="-my-4 inline-block min-h-11 min-w-11 py-4 underline"
                >
                  {evidenceLabel(evidence)}
                </a>
              ) : (
                evidenceLabel(evidence)
              )}
              」
            </p>
          );
        })}
        <p className="text-muted-foreground">
          {new Date(saved.savedAt).toLocaleDateString("ja-JP")} に保存
        </p>
      </div>
    </li>
  );
}

/**
 * 保存したほめ言葉を、1 点ずつ横に見ていく展示。
 * ← → のボタン、← → キー、縦のホイール、スワイプで動く。端では何も起きない。
 */
export function Exhibition({ list, now }: { list: SavedPraise[]; now: number }) {
  const [index, setIndex] = useState(0);
  const scroller = useRef<HTMLUListElement>(null);
  // ボタンなどで向かっている先。動いている途中に続けて押しても、1 点ずつ進むように持つ。
  const target = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const current = useRef(0);
  current.current = index;
  const count = list.length;

  const go = useCallback(
    (step: number) => {
      const from = target.current ?? current.current;
      const next = clampIndex(from + step, count);
      const box = scroller.current;
      const item = box?.children[next] as HTMLElement | undefined;
      if (next === from || !box || !item) return;
      target.current = next;
      setIndex(next);
      box.scrollTo({
        left: item.offsetLeft - (box.clientWidth - item.offsetWidth) / 2,
        behavior: reducedMotion() ? "auto" : "smooth",
      });
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        target.current = null;
      }, MOVING_MS);
    },
    [count],
  );

  /** 指やトラックパッドで横に動かしたときは、真ん中に来た作品に合わせる。 */
  function follow() {
    const box = scroller.current;
    if (!box || target.current !== null) return;
    const centers = Array.from(box.children, (child) => {
      const item = child as HTMLElement;
      return item.offsetLeft + item.offsetWidth / 2;
    });
    setIndex(nearestIndex(centers, box.scrollLeft + box.clientWidth / 2));
  }

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      go(event.key === "ArrowLeft" ? -1 : 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  // 縦のホイールを横の動きにする。端まで来たら、ページの縦の動きに戻す。
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    let sum = 0;
    let lockedUntil = 0;
    function onWheel(event: WheelEvent) {
      if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const step = event.deltaY > 0 ? 1 : -1;
      const from = target.current ?? current.current;
      if (clampIndex(from + step, count) === from) return;
      event.preventDefault();
      const time = event.timeStamp;
      if (time < lockedUntil) return;
      // 行単位で数えるブラウザは、値が小さいので画素に直す。
      sum += event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      if (Math.abs(sum) < WHEEL_STEP) return;
      sum = 0;
      lockedUntil = time + WHEEL_LOCK_MS;
      go(step);
    }
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [go, count]);

  const shown = list[clampIndex(index, count)];

  return (
    <div className="flex flex-col gap-4">
      <div className={fullWidth}>
        <Wall />
        {/* 作品を移るたびに、光を作り直して「一瞬弱まってから付き直す」。 */}
        <div key={index} className="anim-relight pointer-events-none absolute inset-0">
          <Spotlight />
        </div>
        <ul
          ref={scroller}
          onScroll={follow}
          className="relative flex snap-x snap-mandatory items-start overscroll-x-contain gap-4 overflow-x-auto px-[calc(50%-var(--work)/2)] pt-6 pb-10 [--work:min(70vw,24rem)] [scrollbar-width:none] sm:gap-8"
        >
          {list.map((saved, i) => (
            <Work key={saved.id} saved={saved} number={i + 1} now={now} active={i === index} />
          ))}
        </ul>
      </div>

      {/* 操作は、ページが長くても画面の下にいつも見える。 */}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-foreground/20 bg-background/95 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="前の作品"
            className={controlButton}
            onClick={() => go(-1)}
          >
            ←
          </button>
          <p aria-live="polite" className="min-w-20 text-center text-sm font-black tabular-nums">
            {String(index + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}
          </p>
          <button
            type="button"
            aria-label="次の作品"
            className={controlButton}
            onClick={() => go(1)}
          >
            →
          </button>
        </div>
        {shown && (
          <div className="relative">
            <CopyButton
              key={shown.id}
              saved={shown}
              className="h-11 rounded-sm bg-foreground px-4 text-sm font-bold text-background transition-opacity hover:opacity-80"
              messageClassName="absolute right-0 bottom-full mb-4 whitespace-nowrap rounded-sm bg-foreground px-2 py-1 text-xs font-bold text-background empty:hidden"
            />
          </div>
        )}
      </div>
    </div>
  );
}
