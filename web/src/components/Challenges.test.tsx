import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { challengeKey } from "../lib/challenges";
import { Challenges } from "./Challenges";

const actions = [
  { title: "README を書く", detail: "何を作ったか" },
  { title: "もう 1 つ上げる", detail: "見える場所に" },
];

/** 1 つ目だけチェック済みの置き場所。 */
const saved = {
  getItem: (key: string) => (key === challengeKey("dg_1", 0) ? "1" : null),
  setItem: () => {},
  removeItem: () => {},
};

const render = (repeat: "once" | "always") =>
  renderToStaticMarkup(
    <Challenges diagnosisId="dg_1" actions={actions} storage={saved} repeat={repeat}>
      <a href="#/questions">もう一度診断する</a>
    </Challenges>,
  );

describe("挑戦状の画面", () => {
  it("覚えているチェックは、線で消した見た目で出し、達成の数を数える", () => {
    const html = render("once");
    expect(html).toContain("1 / 2 達成");
    expect(html.match(/line-through/g)?.length).toBeGreaterThan(0);
  });

  it("demo（always）では、覚えていても読まない。チェックが 0 でも「もう一度診断する」は押せる", () => {
    const html = render("always");
    expect(html).toContain("0 / 2 達成");
    expect(html).not.toContain("line-through");
    expect(html).toContain('href="#/questions"');
    expect(html).toContain("もう一度診断する");
  });
});
