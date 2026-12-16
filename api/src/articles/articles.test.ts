import { describe, expect, it } from "vitest";
import qiita from "../fixtures/qiita-items.json";
import zenn from "../fixtures/zenn-articles.json";
import { qiitaToEvidences, zennToEvidences } from "./articles";

describe("zennToEvidences", () => {
  it("見本は 2 件になり、ID は小文字・英数字以外は _ になる", () => {
    const evidences = zennToEvidences(zenn);
    expect(evidences).toHaveLength(2);
    expect(evidences[0]).toMatchObject({
      id: "ev_zenn_react_hooks_memo_2026",
      kind: "article",
      site: "zenn",
      likeCount: 5,
      url: "https://zenn.dev/sample_user/articles/React-Hooks-memo-2026",
    });
  });

  it("壊れた返事は例外になる", () => {
    expect(() => zennToEvidences({ articles: [{ slug: "a" }] })).toThrow();
    expect(() => zennToEvidences(null)).toThrow();
  });

  it("path が「/」で始まらない形などは例外にする（zenn.dev の後ろにつなぐと、別の host になりうる）", () => {
    const first = zenn.articles[0] as Record<string, unknown>;
    for (const path of ["//evil.example/x", "/@evil.example/x", "evil.example/x", "/ space"]) {
      expect(() => zennToEvidences({ articles: [{ ...first, path }] })).toThrow();
    }
    // 「/」で始まらないと、host が zenn.dev ではなくなる。
    expect(new URL(`https://zenn.dev${"evil.example/x"}`).host).toBe("zenn.devevil.example");
  });
});

describe("qiitaToEvidences", () => {
  it("見本は 2 件になり、ID は小文字になる", () => {
    const evidences = qiitaToEvidences(qiita);
    expect(evidences).toHaveLength(2);
    expect(evidences[1]).toMatchObject({
      id: "ev_qiita_abc123def456ghi789jk",
      site: "qiita",
      likeCount: 3,
    });
  });

  it("壊れた返事は例外になる", () => {
    expect(() => qiitaToEvidences({})).toThrow();
    expect(() =>
      qiitaToEvidences([
        { id: "x", title: "t", url: "not a url", likes_count: 1, created_at: "x" },
      ]),
    ).toThrow();
  });
});
