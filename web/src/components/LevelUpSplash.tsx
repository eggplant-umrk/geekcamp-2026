import type { Diagnosis } from "@next-commit/shared";
import { useEffect, useState } from "react";
import { markLevelUpSeen, shouldShowLevelUp } from "@/lib/levelUp";

const SHOW_MS = 1600;
const FADE_MS = 400;

function readStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 前回よりレベルが上がったときだけ、赤一色の画面に白い大きな「1 → 2」を出してから消す。押せば飛ばせる。 */
export function LevelUpSplash({ diagnosis }: { diagnosis: Diagnosis }) {
  // 開いた時点で一度だけ決める（見た印は、出した時点で付ける）。
  const [visible, setVisible] = useState(() =>
    shouldShowLevelUp(
      diagnosis,
      readStorage(),
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
  );
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (visible) markLevelUpSeen(diagnosis.id, readStorage());
  }, [visible, diagnosis.id]);

  useEffect(() => {
    if (!visible) return;
    const startFade = setTimeout(() => setLeaving(true), SHOW_MS);
    return () => clearTimeout(startFade);
  }, [visible]);

  useEffect(() => {
    if (!leaving) return;
    const end = setTimeout(() => setVisible(false), FADE_MS);
    return () => clearTimeout(end);
  }, [leaving]);

  if (!visible || !diagnosis.diff) return null;

  return (
    <button
      type="button"
      aria-label={`レベルが ${diagnosis.diff.previousLevel} から ${diagnosis.level.level} に上がりました。押すと閉じます`}
      onClick={() => setLeaving(true)}
      className={`fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-[#E8322F] text-white ${
        leaving
          ? "animate-out fade-out fill-mode-forwards duration-400"
          : "animate-in fade-in duration-200"
      }`}
    >
      <span
        aria-hidden="true"
        className="animate-in zoom-in-50 fade-in whitespace-nowrap text-[min(30vw,40vh)] font-black leading-none tracking-tighter duration-500"
      >
        {diagnosis.diff.previousLevel} → {diagnosis.level.level}
      </span>
    </button>
  );
}
