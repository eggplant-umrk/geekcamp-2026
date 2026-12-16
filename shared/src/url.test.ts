import { describe, expect, it } from "vitest";
import { EventSchema } from "./event";
import { HttpUrlSchema } from "./url";

describe("HttpUrlSchema", () => {
  it("http と https は通す", () => {
    expect(HttpUrlSchema.safeParse("https://github.com/a/b").success).toBe(true);
    expect(HttpUrlSchema.safeParse("http://example.com/").success).toBe(true);
  });

  it("javascript:・data:・ftp: は通さない", () => {
    for (const url of ["javascript:alert(1)", "data:text/html,x", "ftp://example.com/"]) {
      expect(HttpUrlSchema.safeParse(url).success).toBe(false);
    }
  });

  it("イベントの url にも使う（javascript: のイベントは読めない）", () => {
    const shape = EventSchema.shape.url;
    expect(shape.safeParse("javascript:alert(1)").success).toBe(false);
  });
});
