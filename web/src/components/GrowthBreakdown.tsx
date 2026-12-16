import type { DiagnosisDiff } from "@next-commit/shared";
import { growthItems } from "../lib/growth";
import { CountUp } from "./CountUp";

/**
 * 前回からの伸びの内訳。増えたものは大きな赤い数字、減ったものは黒で小さく。
 * 0 の項目は出さない。全部 0 なら「数は前回と同じです」。初めての診断（diff が null）では出さない。
 */
export function GrowthBreakdown({ diff, start }: { diff: DiagnosisDiff | null; start: boolean }) {
  if (!diff) return null;
  const { gains, drops, same } = growthItems(diff.countsDelta);
  return (
    <div className="flex flex-col gap-3">
      {gains.length > 0 && (
        <ul className="flex flex-wrap gap-x-8 gap-y-3">
          {gains.map((item) => (
            <li key={item.key} className="flex flex-col gap-1">
              <span className="sr-only">
                +{item.value} {item.label}
              </span>
              <span
                aria-hidden="true"
                className="text-5xl leading-none font-black tracking-tighter text-signal sm:text-6xl"
              >
                <CountUp value={item.value} start={start} prefix="+" />
              </span>
              <span aria-hidden="true" className="text-xs font-bold">
                {item.label}
              </span>
            </li>
          ))}
        </ul>
      )}
      {drops.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold">
          {drops.map((item) => (
            <li key={item.key}>
              −{Math.abs(item.value)} {item.label}
            </li>
          ))}
        </ul>
      )}
      {same && <p className="text-xs font-bold text-muted-foreground">数は前回と同じです</p>}
    </div>
  );
}
