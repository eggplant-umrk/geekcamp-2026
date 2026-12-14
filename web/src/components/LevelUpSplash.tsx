import type { Diagnosis } from "@next-commit/shared";
import { useEffect, useState } from "react";
import { apiMode } from "@/api/mode";
import { levelUpRepeatFor, markLevelUpSeen } from "@/lib/levelUp";

// 合わせて 2 秒以内（出ている 1.5 秒 + 消える 0.4 秒）。
const SHOW_MS = 1500;
const FADE_MS = 400;

function readStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const COLORS = ["#ffffff", "#161616", "#f2efe6", "#ffffff"];

/** かけら（三角と四角）。見た目が毎回同じになるよう、番号から決める（乱数は使わない）。 */
const shards = Array.from({ length: 30 }, (_, index) => {
  const angle = (index * 137.5 * Math.PI) / 180;
  const distance = 28 + ((index * 17) % 34);
  return {
    dx: Math.round(Math.cos(angle) * distance),
    dy: Math.round(Math.sin(angle) * distance),
    rot: `${(index % 2 === 0 ? 1 : -1) * (180 + ((index * 53) % 360))}deg`,
    size: 1.6 + ((index * 7) % 5) * 0.9,
    triangle: index % 3 !== 0,
    color: COLORS[index % COLORS.length],
    delay: `${0.2 + (index % 5) * 0.03}s`,
  };
});

/**
 * 前回よりレベルが上がったときだけ、赤一色の画面に白い大きな「1 → 2」を出して、かけらを飛ばす。
 * 押せば飛ばせる。消え始めたら onLeave を呼ぶ（後ろの画面の動きを始める合図）。
 * 出すかどうかは親が決める（shouldShowLevelUp）。この部品は出すと決まったときだけ置く。
 */
export function LevelUpSplash({
  diagnosis,
  onLeave,
}: {
  diagnosis: Diagnosis;
  onLeave: () => void;
}) {
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);

  // 出した時点で、見た印を付ける（発表用の見本 demo では残さない。levelUp.ts）。
  useEffect(() => {
    markLevelUpSeen(diagnosis.id, readStorage(), levelUpRepeatFor(apiMode));
  }, [diagnosis.id]);

  useEffect(() => {
    const timer = setTimeout(() => setLeaving(true), SHOW_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!leaving) return;
    onLeave();
    const timer = setTimeout(() => setGone(true), FADE_MS);
    return () => clearTimeout(timer);
  }, [leaving, onLeave]);

  if (gone || !diagnosis.diff) return null;

  return (
    <button
      type="button"
      aria-label={`レベルが ${diagnosis.diff.previousLevel} から ${diagnosis.level.level} に上がりました。押すと閉じます`}
      onClick={() => setLeaving(true)}
      className={`fixed inset-0 z-50 flex cursor-pointer items-center justify-center overflow-hidden bg-[#E8322F] text-white ${
        leaving ? "animate-out fade-out fill-mode-forwards duration-400" : ""
      }`}
    >
      <div
        aria-hidden="true"
        className="anim-jolt absolute inset-0 flex items-center justify-center"
      >
        {shards.map((shard, index) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: かけらは並びが変わらない飾り
            key={index}
            className="anim-burst absolute"
            style={
              {
                "--dx": shard.dx,
                "--dy": shard.dy,
                "--rot": shard.rot,
                "--delay": shard.delay,
                width: `${shard.size}vmin`,
                height: `${shard.size}vmin`,
                background: shard.color,
                clipPath: shard.triangle ? "polygon(50% 0, 100% 100%, 0 100%)" : undefined,
              } as React.CSSProperties
            }
          />
        ))}
        <span className="anim-slam relative whitespace-nowrap text-[min(22vw,32vh)] font-black leading-none tracking-tighter">
          {diagnosis.diff.previousLevel} → {diagnosis.level.level}
        </span>
      </div>
    </button>
  );
}
