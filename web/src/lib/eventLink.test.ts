import { describe, expect, it } from "vitest";
import { isEventLinkable } from "./eventLink";

describe("isEventLinkable", () => {
  it("本物のモード（api）だけリンクにする", () => {
    expect(isEventLinkable("api")).toBe(true);
  });

  it("見本のモード（demo・mock）はリンクにしない", () => {
    expect(isEventLinkable("demo")).toBe(false);
    expect(isEventLinkable("mock")).toBe(false);
  });
});
