import { describe, expect, it } from "vitest";
import { clampIndex, nearestIndex, readView, VIEW_KEY, writeView } from "./exhibit";

describe("ネタ帳の表示を覚える", () => {
  it("覚えた表示を読む。何も無ければ展示", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };
    expect(readView(storage)).toBe("exhibit");
    writeView(storage, "list");
    expect(store.get(VIEW_KEY)).toBe("list");
    expect(readView(storage)).toBe("list");
  });

  it("保存が使えないときも止まらず、展示から始める", () => {
    const broken = {
      getItem: () => {
        throw new Error("使えない");
      },
      setItem: () => {
        throw new Error("使えない");
      },
    };
    expect(readView(broken)).toBe("exhibit");
    expect(readView(null)).toBe("exhibit");
    expect(() => writeView(broken, "list")).not.toThrow();
  });
});

describe("展示の番号", () => {
  it("端より先には行かない", () => {
    expect(clampIndex(-1, 3)).toBe(0);
    expect(clampIndex(3, 3)).toBe(2);
    expect(clampIndex(0, 0)).toBe(0);
  });

  it("中心にいちばん近い作品を選ぶ", () => {
    expect(nearestIndex([100, 400, 700], 380)).toBe(1);
    expect(nearestIndex([100, 400, 700], 9999)).toBe(2);
    expect(nearestIndex([], 0)).toBe(0);
  });
});
