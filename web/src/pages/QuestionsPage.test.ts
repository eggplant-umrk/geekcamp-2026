import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 折り返しの位置は jsdom では測れないので、見た目は測らない（画面で確かめる）。
// 画面の部品は "@/" の別名を使っていて、この設定では読み込めないため、
// 問いの文の要素に CSS（.phrase）が当たる印が付いていることを、ソースで確かめる。
const page = readFileSync(new URL("./QuestionsPage.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../index.css", import.meta.url), "utf8");

describe("問いの文の折り返しの印", () => {
  it("問いの文の要素（span 3 つと legend 1 つ）すべてに phrase が付く", () => {
    expect(page.match(/<span className="phrase font-bold">/g)).toHaveLength(3);
    expect(page.match(/<legend className="phrase mb-3 font-bold">/g)).toHaveLength(1);
    expect(page).not.toMatch(/<span className="font-bold">/);
    expect(page).not.toMatch(/<legend className="mb-3 font-bold">/);
  });

  it("phrase は auto-phrase と balance を当てる", () => {
    expect(css).toMatch(/@utility phrase \{[^}]*word-break: auto-phrase;[^}]*text-wrap: balance;/);
  });
});
