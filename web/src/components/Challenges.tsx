import type { AiOutput } from "@next-commit/shared";
import { useState } from "react";
import { type ChecklistStorage, readChecks, writeCheck } from "../lib/challenges";
import type { LevelUpRepeat } from "../lib/levelUp";
import { outlineAction } from "./DiagnosisError";
import { Reveal } from "./Reveal";

/**
 * 次にやること（挑戦状）。カードにチェックを付けられる。チェックしたものは線で消した見た目にする。
 * チェックは、診断の ID と番号ごとにブラウザに覚える。demo では覚えない（repeat が always）。
 * 「もう一度診断する」は、チェックが 0 でも押せる。
 */
export function Challenges({
  diagnosisId,
  actions,
  storage,
  repeat,
}: {
  diagnosisId: string;
  actions: AiOutput["nextActions"];
  storage: ChecklistStorage | null;
  repeat: LevelUpRepeat;
}) {
  const [done, setDone] = useState(() => readChecks(diagnosisId, actions.length, storage, repeat));
  const doneCount = done.filter(Boolean).length;

  function toggle(index: number, value: boolean) {
    setDone((prev) => prev.map((item, i) => (i === index ? value : item)));
    writeCheck(diagnosisId, index, value, storage, repeat);
  }

  return (
    <div className="flex flex-col gap-6">
      <ol className="flex flex-col gap-3">
        {actions.map((action, index) => {
          const checked = done[index] ?? false;
          return (
            <Reveal as="li" key={action.title}>
              <label
                className={`flex min-h-11 cursor-pointer gap-4 border-2 border-foreground bg-white p-4 transition-opacity has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground ${
                  checked ? "opacity-60" : ""
                }`}
              >
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={checked}
                  onChange={(event) => toggle(index, event.target.checked)}
                />
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex size-6 shrink-0 items-center justify-center border-2 border-foreground text-sm font-black text-background peer-checked:bg-foreground"
                >
                  {checked ? "✓" : ""}
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="text-xs font-bold tracking-widest text-signal tabular-nums">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span
                    className={`text-base font-bold sm:text-lg ${checked ? "line-through decoration-2" : ""}`}
                  >
                    {action.title}
                  </span>
                  <span
                    className={`text-sm text-muted-foreground ${checked ? "line-through" : ""}`}
                  >
                    {action.detail}
                  </span>
                </span>
              </label>
            </Reveal>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p aria-live="polite" className="text-lg font-black tabular-nums">
          {doneCount} / {actions.length} 達成
        </p>
        <a href="#/questions" className={outlineAction}>
          もう一度診断する
        </a>
      </div>
    </div>
  );
}
