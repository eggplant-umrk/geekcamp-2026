import { describe, expect, it } from "vitest";
import { safeHttpUrl } from "./safeUrl";

describe("safeHttpUrl", () => {
  it("http と https はそのまま返す", () => {
    expect(safeHttpUrl("https://github.com/example/repo")).toBe("https://github.com/example/repo");
    expect(safeHttpUrl("http://example.com/")).toBe("http://example.com/");
  });

  it("javascript:・data:・壊れた URL・空は null（リンクにしない）", () => {
    for (const url of [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      " javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "//evil.example",
      "not a url",
      "",
      null,
      undefined,
    ]) {
      expect(safeHttpUrl(url)).toBeNull();
    }
  });
});
