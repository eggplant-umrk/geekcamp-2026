import type { DiagnosisDiff, Evidence } from "@next-commit/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EvidenceList } from "./EvidenceList";
import { GrowthBreakdown } from "./GrowthBreakdown";
import { LevelScale } from "./LevelScale";

const diff = (countsDelta: DiagnosisDiff["countsDelta"]): DiagnosisDiff => ({
  previousDiagnosisId: "dg_0",
  previousLevel: 1,
  levelChange: 1,
  countsDelta,
  newEvidenceIds: [],
});
const zero = { githubRepos: 0, githubCommits: 0, articles: 0, eventsAttended: 0 };
const render = (value: DiagnosisDiff | null) =>
  renderToStaticMarkup(<GrowthBreakdown diff={value} start />);

describe("伸びの内訳の画面", () => {
  it("0 の項目は出さず、増えたものだけを出す", () => {
    const html = render(diff({ ...zero, githubCommits: 9, eventsAttended: 1 }));
    expect(html).toContain("+9 commit");
    expect(html).toContain("+1 イベント参加");
    expect(html).not.toContain("記事");
    expect(html).not.toContain("リポジトリ");
    expect(html).not.toContain("数は前回と同じです");
  });

  it("マイナスは赤い大きな数字にせず、黒で小さく出す", () => {
    const html = render(diff({ ...zero, articles: -2 }));
    expect(html).toContain("−2 記事");
    expect(html).not.toContain("text-signal");
  });

  it("全部 0 なら「数は前回と同じです」。初めての診断（diff が null）では何も出さない", () => {
    expect(render(diff(zero))).toContain("数は前回と同じです");
    expect(render(null)).toBe("");
  });
});

describe("レベルのものさし", () => {
  it("今のレベルに「いまここ」を出し、条件の文は出さない", () => {
    const html = renderToStaticMarkup(<LevelScale current={2} previous={1} />);
    expect(html.match(/いまここ/g)).toHaveLength(1);
    expect(html).toContain("bg-signal");
    expect(html).not.toContain("以上");
  });
});

describe("根拠の NEW の印", () => {
  const evidence = (id: string): Evidence => ({
    id,
    kind: "answer",
    title: `題名 ${id}`,
    occurredAt: "2026-12-10T00:00:00+09:00",
    questionId: "q_best_work",
    questionText: "問い",
    answerText: "答え",
  });

  it("前回には無かった根拠にだけ、赤い NEW を付ける", () => {
    const html = renderToStaticMarkup(
      <EvidenceList
        evidences={[evidence("ev_answer_a"), evidence("ev_answer_b")]}
        newEvidenceIds={new Set(["ev_answer_b"])}
      />,
    );
    expect(html.match(/NEW/g)).toHaveLength(1);
    expect(html.indexOf("NEW")).toBeGreaterThan(html.indexOf("題名 ev_answer_a"));
  });

  it("newEvidenceIds が無いとき（初めての診断など）は NEW を付けない", () => {
    const html = renderToStaticMarkup(<EvidenceList evidences={[evidence("ev_answer_a")]} />);
    expect(html).not.toContain("NEW");
  });
});
