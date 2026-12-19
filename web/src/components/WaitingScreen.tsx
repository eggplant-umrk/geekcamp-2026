import { useEffect, useRef, useState } from "react";
import { particleGather } from "@/lib/particleGather";
import {
  FINISH_MS,
  finishingPercent,
  gatherStrength,
  MIN_WAIT_MS,
  reducedMotionProgress,
  waitingLine,
  waitingPercent,
} from "@/lib/progress";
import { useSendStage } from "../api/sendStatus";

/**
 * 待ち時間。大きな数字が 0 から増え、返事が来る（done）までは 100 にならない。
 * 100 になったら onComplete を 1 度だけ呼ぶ。
 * 動きを減らす設定のときは、数え上げずに、返事が来たらすぐ onComplete を呼ぶ（reducedMotionProgress）。
 */
export function WaitingScreen({ done, onComplete }: { done: boolean; onComplete: () => void }) {
  const [percent, setPercent] = useState(0);
  // 経過の秒（遅い一言の判定用）。秒が変わるときだけ描き直す。
  const [elapsedSec, setElapsedSec] = useState(0);
  // 落ちて自動で送り直している間は、その一言を出す（web/src/api/resend.ts）。
  const stage = useSendStage();
  const doneRef = useRef(done);
  const completeRef = useRef(onComplete);
  doneRef.current = done;
  completeRef.current = onComplete;

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let current = 0;
    let finish: { at: number; from: number } | null = null;
    let end: ReturnType<typeof setTimeout> | undefined;

    const timer = setInterval(() => {
      setElapsedSec(Math.floor((performance.now() - start) / 1000));
      if (reduced) {
        // 演出を止める：数字は動かさず、返事が来たらすぐ結果へ。
        const step = reducedMotionProgress(doneRef.current);
        setPercent(step.percent);
        if (step.complete) {
          clearInterval(timer);
          completeRef.current();
        }
        return;
      }
      const now = performance.now();
      if (!finish && doneRef.current && now - start >= MIN_WAIT_MS) {
        finish = { at: now, from: current };
      }
      current = finish
        ? finishingPercent(finish.from, now - finish.at, FINISH_MS)
        : waitingPercent(now - start);
      particleGather.value = gatherStrength(current);
      setPercent(Math.floor(current));
      if (current >= 100) {
        clearInterval(timer);
        end = setTimeout(() => completeRef.current(), 300);
      }
    }, 40);

    return () => {
      clearInterval(timer);
      clearTimeout(end);
      particleGather.value = 0;
    };
  }, []);

  return (
    // 待ち中は入力欄が無い。数字の描き直しのたびにマウスの I 形カーソルが出入りしてちらつくので、選択とカーソル変化を止める。
    <div className="flex cursor-default flex-col items-center gap-6 text-center select-none">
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
        {waitingLine(percent, stage, elapsedSec * 1000)}
      </p>
    </div>
  );
}
