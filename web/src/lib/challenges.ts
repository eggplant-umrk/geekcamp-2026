import type { LevelUpRepeat } from "./levelUp";

/** 「やった」印を置く場所（localStorage の一部だけを使う。テストでは偽物を渡す）。 */
export type ChecklistStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const challengeKey = (diagnosisId: string, index: number) =>
  `challenge-done:${diagnosisId}:${index}`;

/**
 * 次にやること（挑戦状）のチェックを読む。診断の ID と番号ごとに覚える。
 * never（発表用の見本 demo）は、印を読まない。デモの診断は毎回同じ ID なので、
 * 残すと、リハーサルのチェックが本番に残ってしまうため（レベルアップの演出と同じ考え方）。
 */
export function readChecks(
  diagnosisId: string,
  count: number,
  storage: ChecklistStorage | null,
  repeat: LevelUpRepeat,
): boolean[] {
  return Array.from({ length: count }, (_, index) => {
    if (repeat === "always") return false;
    try {
      return storage?.getItem(challengeKey(diagnosisId, index)) === "1";
    } catch {
      return false;
    }
  });
}

/** チェックを覚える（外したら消す）。demo では残さない。書けなくても、画面は止めない。 */
export function writeCheck(
  diagnosisId: string,
  index: number,
  done: boolean,
  storage: ChecklistStorage | null,
  repeat: LevelUpRepeat,
): void {
  if (repeat === "always") return;
  try {
    if (done) storage?.setItem(challengeKey(diagnosisId, index), "1");
    else storage?.removeItem(challengeKey(diagnosisId, index));
  } catch {
    // 書けない環境（プライベートモードなど）では、覚えずに進める。
  }
}
