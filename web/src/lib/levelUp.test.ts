import type { Diagnosis } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import demoFreshman from "../demo/freshman.json";
import { isLevelUp, levelUpSeenKey, markLevelUpSeen, shouldShowLevelUp } from "./levelUp";

type Raw = { diagnoses?: unknown[] };

/** 見本の診断から、前回との差分つき・なしの診断を作る。 */
function sample(previousLevel: number | null, level: number): Diagnosis {
  const base = ((demoFreshman as Raw).diagnoses ?? [demoFreshman])[0] as Diagnosis;
  return {
    ...base,
    id: "dg_test",
    level: { ...base.level, level },
    diff:
      previousLevel === null
        ? null
        : ({ ...(base.diff ?? {}), previousLevel, levelChange: level - previousLevel } as never),
  } as Diagnosis;
}

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

describe("レベルが上がった演出を出すか", () => {
  it("前回よりレベルが上がったときだけ出す", () => {
    expect(isLevelUp(sample(1, 2))).toBe(true);
    expect(isLevelUp(sample(2, 2))).toBe(false);
    expect(isLevelUp(sample(null, 2))).toBe(false);
  });

  it("同じ診断では 1 回だけ出す", () => {
    const storage = fakeStorage();
    const diagnosis = sample(1, 2);
    expect(shouldShowLevelUp(diagnosis, storage, false)).toBe(true);
    markLevelUpSeen(diagnosis.id, storage);
    expect(storage.getItem(levelUpSeenKey(diagnosis.id))).toBe("1");
    expect(shouldShowLevelUp(diagnosis, storage, false)).toBe(false);
  });

  it("「視差効果を減らす」が有効なら出さない", () => {
    expect(shouldShowLevelUp(sample(1, 2), fakeStorage(), true)).toBe(false);
  });

  it("保存の場所が使えなくても、落ちない", () => {
    const broken = {
      getItem: () => {
        throw new Error("使えない");
      },
      setItem: () => {
        throw new Error("使えない");
      },
    };
    expect(shouldShowLevelUp(sample(1, 2), broken, false)).toBe(false);
    expect(() => markLevelUpSeen("dg_test", broken)).not.toThrow();
  });
});
