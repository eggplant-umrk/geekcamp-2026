import { describe, expect, it } from "vitest";
import { challengeKey, readChecks, writeCheck } from "./challenges";

/** 呼ばれたことを覚える、偽の置き場所。 */
function fakeStorage() {
  const store = new Map<string, string>();
  const calls: string[] = [];
  return {
    store,
    calls,
    getItem: (key: string) => {
      calls.push(`get ${key}`);
      return store.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      calls.push(`set ${key}`);
      store.set(key, value);
    },
    removeItem: (key: string) => {
      calls.push(`remove ${key}`);
      store.delete(key);
    },
  };
}

describe("挑戦状のチェックを覚える", () => {
  it("診断の ID と番号ごとに覚え、外したら消す（once）", () => {
    const storage = fakeStorage();
    writeCheck("dg_1", 1, true, storage, "once");
    expect(storage.store.get(challengeKey("dg_1", 1))).toBe("1");
    expect(readChecks("dg_1", 3, storage, "once")).toEqual([false, true, false]);
    // 別の診断には影響しない。
    expect(readChecks("dg_2", 3, storage, "once")).toEqual([false, false, false]);
    writeCheck("dg_1", 1, false, storage, "once");
    expect(readChecks("dg_1", 3, storage, "once")).toEqual([false, false, false]);
  });

  it("demo（always）では覚えない。読みも書きもしない", () => {
    const storage = fakeStorage();
    storage.store.set(challengeKey("dg_1", 0), "1");
    storage.calls.length = 0;
    writeCheck("dg_1", 1, true, storage, "always");
    writeCheck("dg_1", 1, false, storage, "always");
    expect(readChecks("dg_1", 2, storage, "always")).toEqual([false, false]);
    expect(storage.calls).toEqual([]);
    expect(storage.store.size).toBe(1);
  });

  it("置き場所が使えなくても止まらない", () => {
    const broken = {
      getItem: () => {
        throw new Error("使えない");
      },
      setItem: () => {
        throw new Error("使えない");
      },
      removeItem: () => {
        throw new Error("使えない");
      },
    };
    expect(readChecks("dg_1", 2, broken, "once")).toEqual([false, false]);
    expect(() => writeCheck("dg_1", 0, true, broken, "once")).not.toThrow();
    expect(readChecks("dg_1", 2, null, "once")).toEqual([false, false]);
  });
});
