import { DiagnosisSchema, type Evidence } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { createDebugAuth } from "../auth";
import { createFixturePraiseWriter } from "../diagnosis/fixture-praise";
import { createDiagnosisRunner } from "../diagnosis/runner";
import {
  createFixtureActivitySource,
  createFixtureEventSource,
  FIXTURE_LOGINS,
} from "../diagnosis/sources";
import { computeDiff, computeLevel, countActivity, LEVEL_RULE_VERSION } from "../level/level";
import { createMemoryStore } from "../store";
import { answersToEvidences, SELF_REPORT_QUESTIONS, selfReportEvidenceId } from "./answers";
import { QUESTIONS } from "./questions";

const NOW = "2026-12-17T12:00:00+09:00";

function evidencesOf(answers: { questionId: string; answerText: string }[]): Evidence[] {
  return answersToEvidences(answers, QUESTIONS, NOW);
}

describe("本人の申告：幅から数への対応", () => {
  it("選んだ幅のいちばん小さい数になる（選択肢は全部、対応がある）", () => {
    expect(SELF_REPORT_QUESTIONS.q_events_count?.counts).toEqual({
      "0 回": 0,
      "1〜2 回": 1,
      "3〜5 回": 3,
      "6 回以上": 6,
    });
    expect(SELF_REPORT_QUESTIONS.q_articles_count?.counts).toEqual({
      "0 本": 0,
      "1〜2 本": 1,
      "3〜5 本": 3,
      "6 本以上": 6,
    });
    for (const [id, def] of Object.entries(SELF_REPORT_QUESTIONS)) {
      const q = QUESTIONS.find((x) => x.id === id);
      expect(q?.answerType === "choice" ? [...q.choices].sort() : []).toEqual(
        Object.keys(def.counts).sort(),
      );
    }
  });

  it("答えが self_report の根拠になり、answer の根拠は二重に作らない", () => {
    const evidences = evidencesOf([
      { questionId: "q_events_count", answerText: "3〜5 回" },
      { questionId: "q_articles_count", answerText: "6 本以上" },
    ]);
    expect(evidences).toHaveLength(2);
    expect(evidences[0]).toMatchObject({
      id: "ev_self_events_attended",
      kind: "self_report",
      metric: "events_attended",
      count: 3,
    });
    expect(evidences[1]).toMatchObject({ id: "ev_self_articles", metric: "articles", count: 6 });
    expect(selfReportEvidenceId("articles")).toBe("ev_self_articles");
  });
});

describe("本人の申告：レベルの数", () => {
  const self = (metric: "events_attended" | "articles", count: number): Evidence => ({
    id: `ev_self_${metric}`,
    kind: "self_report",
    title: "問い",
    occurredAt: NOW,
    metric,
    count,
    questionId: "q_x",
    questionText: "問い",
    answerText: "答え",
  });
  const article: Evidence = {
    id: "ev_article_1",
    kind: "article",
    title: "記事",
    occurredAt: NOW,
    site: "zenn",
    url: "https://zenn.dev/a",
    likeCount: 0,
  };

  it("self_report の count が articles・eventsAttended に入る", () => {
    const counts = countActivity([self("articles", 3), self("events_attended", 6)]);
    expect(counts.articles).toBe(3);
    expect(counts.eventsAttended).toBe(6);
  });

  it("本物の記事と両方あるときは、大きい方を使う", () => {
    expect(countActivity([article, self("articles", 0)]).articles).toBe(1);
    expect(countActivity([article, self("articles", 3)]).articles).toBe(3);
  });

  it("答えが無いときは 0", () => {
    const counts = countActivity([]);
    expect(counts.articles).toBe(0);
    expect(counts.eventsAttended).toBe(0);
  });

  it("0 と答えたら 0 のまま", () => {
    expect(countActivity([self("events_attended", 0)]).eventsAttended).toBe(0);
  });

  it("規則の版が違う前回とは、差を出さない", () => {
    expect(LEVEL_RULE_VERSION).toBe("2026-12-17-v4");
    const current = computeLevel(countActivity([self("articles", 1)]));
    const previous = {
      diagnosisId: "dg_prev",
      level: { ...computeLevel(countActivity([])), ruleVersion: "2026-12-16-v3" },
      evidenceIds: [],
    };
    expect(computeDiff({ level: current, evidences: [self("articles", 1)] }, previous)).toBeNull();
  });
});

describe("本人の申告：診断 API", () => {
  function makeApp() {
    const store = createMemoryStore();
    const runner = createDiagnosisRunner({
      activity: createFixtureActivitySource(),
      events: createFixtureEventSource({ fetchedAt: NOW }),
      praiseWriter: createFixturePraiseWriter(),
      store,
      now: () => NOW,
      newId: () => "diag_self_1",
    });
    return createApp({
      store,
      runner,
      auth: createDebugAuth("11111111-1111-4111-8111-111111111111"),
    });
  }
  const post = (body: Record<string, unknown>) =>
    makeApp().request("/api/diagnoses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ githubLogin: FIXTURE_LOGINS.freshman, interests: [], ...body }),
    });

  it("答えが数に入り、DiagnosisSchema（根拠 ID の確かめ）を通る", async () => {
    const res = await post({
      answers: [
        { questionId: "q_events_count", answerText: "1〜2 回" },
        { questionId: "q_articles_count", answerText: "3〜5 本" },
      ],
    });
    expect(res.status).toBe(201);
    const d = DiagnosisSchema.parse(await res.json());
    expect(d.level.counts.eventsAttended).toBe(1);
    expect(d.level.counts.articles).toBe(3);
    expect(d.evidences.some((e) => e.id === "ev_self_articles")).toBe(true);
  });

  it("答えなしは 0（今までどおり 201）", async () => {
    const res = await post({});
    expect(res.status).toBe(201);
    const d = DiagnosisSchema.parse(await res.json());
    expect(d.level.counts.articles).toBe(0);
    expect(d.level.counts.eventsAttended).toBe(0);
  });

  it("選択肢に無い答えは 400", async () => {
    const res = await post({ answers: [{ questionId: "q_events_count", answerText: "10 回" }] });
    expect(res.status).toBe(400);
  });
});
