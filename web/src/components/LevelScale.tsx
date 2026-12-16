import { LEVELS, redSegments } from "../lib/growth";

/**
 * レベルのものさし（1〜5）。今のレベルに赤い丸と「いまここ」、前回から今回までの線は赤。
 * 各レベルの条件は書かない（条件はコードの決まりで、画面に書き写さない）。
 */
export function LevelScale({ current, previous }: { current: number; previous: number | null }) {
  const red = redSegments(previous, current);
  return (
    <div className="flex flex-col gap-1">
      <span className="sr-only">
        レベルは 1 から 5 まで。いまはレベル {current}
        {previous !== null ? `、前回はレベル ${previous}` : ""}
      </span>
      <ol aria-hidden="true" className="flex items-end pt-6">
        {LEVELS.map((level) => {
          const isCurrent = level === current;
          const isPrevious = level === previous && level !== current;
          return (
            <li key={level} className="flex flex-1 items-end last:flex-none">
              <div className="relative flex flex-col items-center gap-1">
                {isCurrent && (
                  <span
                    className={`absolute -top-6 text-xs font-black tracking-widest whitespace-nowrap text-signal-text ${
                      level === 1 ? "left-0" : level === 5 ? "right-0" : "left-1/2 -translate-x-1/2"
                    }`}
                  >
                    いまここ
                  </span>
                )}
                <span
                  className={
                    isCurrent
                      ? "size-5 rounded-full bg-signal"
                      : isPrevious
                        ? "size-3 rounded-full border-2 border-foreground bg-background"
                        : "size-3 rounded-full bg-foreground/30"
                  }
                />
                <span
                  className={`text-xs font-black tabular-nums ${isCurrent ? "text-signal-text" : "text-foreground/60"}`}
                >
                  {level}
                </span>
              </div>
              {level < 5 && (
                <span
                  className={`mb-[1.375rem] h-0.5 flex-1 ${red[level - 1] ? "bg-signal" : "bg-foreground/30"}`}
                />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
