import { useEffect, useRef, useState } from "react";
import { particleGather } from "@/lib/particleGather";
import {
  FINISH_MS,
  FINISH_REDUCED_MS,
  finishingPercent,
  gatherStrength,
  MIN_WAIT_MS,
  MIN_WAIT_REDUCED_MS,
  statusLine,
  waitingPercent,
} from "@/lib/progress";

/**
 * 待ち時間。大きな数字が 0 から増え、返事が来る（done）までは 100 にならない。
 * 100 になったら onComplete を 1 度だけ呼ぶ。
 */
export function WaitingScreen({ done, onComplete }: { done: boolean; onComplete: () => void }) {
  const [percent, setPercent] = useState(0);
  const doneRef = useRef(done);
  const completeRef = useRef(onComplete);
  doneRef.current = done;
  completeRef.current = onComplete;

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const minWait = reduced ? MIN_WAIT_REDUCED_MS : MIN_WAIT_MS;
    const finishMs = reduced ? FINISH_REDUCED_MS : FINISH_MS;
    const start = performance.now();
    let current = 0;
    let finish: { at: number; from: number } | null = null;
    let end: ReturnType<typeof setTimeout> | undefined;

    const timer = setInterval(() => {
      const now = performance.now();
      if (!finish && doneRef.current && now - start >= minWait) finish = { at: now, from: current };
      current = finish
        ? finishingPercent(finish.from, now - finish.at, finishMs)
        : waitingPercent(now - start);
      particleGather.value = gatherStrength(current);
      setPercent(Math.floor(current));
      if (current >= 100) {
        clearInterval(timer);
        end = setTimeout(() => completeRef.current(), reduced ? 0 : 300);
      }
    }, 40);

    return () => {
      clearInterval(timer);
      clearTimeout(end);
      particleGather.value = 0;
    };
  }, []);

  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <p className="text-[min(34vw,12rem)] leading-none font-black tracking-tighter tabular-nums [text-shadow:0_0_40px_rgb(255_255_255/0.35)]">
        {percent}
      </p>
      <div
        role="progressbar"
        aria-label="診断の進み具合"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-px w-full max-w-sm bg-white/20"
      >
        <div className="h-px bg-white" style={{ width: `${percent}%` }} />
      </div>
      <p aria-live="polite" className="text-xs tracking-[0.3em] text-white/60">
        {statusLine(percent)}
      </p>
    </div>
  );
}
