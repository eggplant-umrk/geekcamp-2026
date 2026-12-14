import type { Diagnosis } from "@next-commit/shared";
import type { ApiMode } from "@/api/mode";

/** 「見た」印を置く場所（localStorage の一部だけを使う。テストでは偽物を渡す）。 */
export type SeenStorage = Pick<Storage, "getItem" | "setItem">;

export const levelUpSeenKey = (diagnosisId: string) => `levelup-seen:${diagnosisId}`;

/**
 * 演出の出し方。
 * - once：同じ診断では 1 回だけ（見た印を localStorage に残す）。本物の api と、ふだんの見本（mock）
 * - always：上がったときは毎回出す（印を読まない・残さない）。発表用の見本（demo）。
 *   デモの診断は毎回同じ ID なので、印を残すと、同じパソコンでリハーサルしたあとの本番で出なくなるため
 */
export type LevelUpRepeat = "once" | "always";

/** 取得先から、演出の出し方を決める。 */
export function levelUpRepeatFor(mode: ApiMode): LevelUpRepeat {
  return mode === "demo" ? "always" : "once";
}

/** 前回よりレベルが上がった診断か。初めての診断（diff が null）は上がった扱いにしない。 */
export function isLevelUp(diagnosis: Diagnosis): boolean {
  return diagnosis.diff !== null && diagnosis.level.level > diagnosis.diff.previousLevel;
}

/**
 * レベルが上がった演出を出すか。
 * 前回より上がったときだけ。「視差効果を減らす」が有効なら、どの出し方でも出さない。
 * once なら同じ診断では 1 回だけ。always なら見た印を読まずに毎回出す。
 */
export function shouldShowLevelUp(
  diagnosis: Diagnosis,
  storage: SeenStorage | null,
  prefersReducedMotion: boolean,
  repeat: LevelUpRepeat = "once",
): boolean {
  if (!isLevelUp(diagnosis) || prefersReducedMotion) return false;
  if (repeat === "always") return true;
  try {
    return storage?.getItem(levelUpSeenKey(diagnosis.id)) == null;
  } catch {
    return false;
  }
}

/** 演出を見た印を付ける。always のときは残さない。書けなくても、画面は止めない。 */
export function markLevelUpSeen(
  diagnosisId: string,
  storage: SeenStorage | null,
  repeat: LevelUpRepeat = "once",
): void {
  if (repeat === "always") return;
  try {
    storage?.setItem(levelUpSeenKey(diagnosisId), "1");
  } catch {
    // 書けない環境（プライベートモードなど）では、印なしで進める。
  }
}
