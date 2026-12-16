import { beforeEach, describe, expect, it } from "vitest";
import { clearCurtain, dropCurtain, isCurtainPending } from "./curtain";

describe("curtain（暗い画面から結果の画面へ移る幕）", () => {
  // 状態はモジュールの中に残るので、各テストの前に戻す（順番に依存しない）
  beforeEach(() => {
    clearCurtain();
  });

  it("初めは幕が下りていない", () => {
    expect(isCurtainPending()).toBe(false);
  });

  it("dropCurtain の後は幕が下りている", () => {
    dropCurtain();
    expect(isCurtainPending()).toBe(true);
  });

  it("dropCurtain を重ねても下りたまま", () => {
    dropCurtain();
    dropCurtain();
    expect(isCurtainPending()).toBe(true);
  });

  it("clearCurtain の後は幕が下りていない", () => {
    dropCurtain();
    clearCurtain();
    expect(isCurtainPending()).toBe(false);
  });
});
