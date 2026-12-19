import { DiagnosisSchema, QuestionListSchema } from "@next-commit/shared";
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
import { createMemoryStore } from "../store";
import { answerEvidenceId, answersToEvidences, checkAnswers } from "./answers";
import { QUESTIONS } from "./questions";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const NOW = "2026-12-13T12:00:00+09:00";

function makeApp() {
  const store = createMemoryStore();
  const runner = createDiagnosisRunner({
    activity: createFixtureActivitySource(),
    events: createFixtureEventSource({ fetchedAt: NOW }),
    praiseWriter: createFixturePraiseWriter(),
    store,
    now: () => NOW,
    newId: () => "diag_q_1",
  });
  return createApp({ store, runner, auth: createDebugAuth(USER_ID) });
}

const post = (app: ReturnType<typeof makeApp>, body: Record<string, unknown>) =>
  app.request("/api/diagnoses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ githubLogin: FIXTURE_LOGINS.sophomore, interests: [], ...body }),
  });

describe("GET /api/questions", () => {
  it("問いの一覧が shared の形で、8 つ、ID が重ならない", async () => {
    const res = await makeApp().request("/api/questions");
    expect(res.status).toBe(200);
    const list = QuestionListSchema.parse(await res.json());
    expect(list.questions).toHaveLength(8);
    expect(list.questions.map((q) => q.id)).toEqual([
      "q_interest_area",
      "q_learn_style",
      "q_best_work",
      "q_event_style",
      "q_next_month",
      "q_events_count",
      "q_articles_count",
      "q_home_region",
    ]);
    expect(new Set(list.questions.map((q) => q.id)).size).toBe(8);
  });
});

describe("答えを根拠にする", () => {
  it("答えが answer の根拠になり、ID は毎回同じ", async () => {
    const answers = [{ questionId: "q_best_work", answerText: "友だちと作った時間割アプリ" }];
    const first = DiagnosisSchema.parse(await (await post(makeApp(), { answers })).json());
    const second = DiagnosisSchema.parse(await (await post(makeApp(), { answers })).json());
    const evidence = first.evidences.find((e) => e.kind === "answer");
    expect(evidence).toMatchObject({
      id: "ev_answer_best_work",
      kind: "answer",
      questionId: "q_best_work",
      answerText: "友だちと作った時間割アプリ",
      occurredAt: NOW,
    });
    expect(second.evidences.map((e) => e.id)).toEqual(first.evidences.map((e) => e.id));
    // 答えはレベルに数えない。
    const without = DiagnosisSchema.parse(await (await post(makeApp(), {})).json());
    expect(first.level.level).toBe(without.level.level);
  });

  it("答え無しでも今までどおり 201 で、answer の根拠は無い", async () => {
    const res = await post(makeApp(), {});
    expect(res.status).toBe(201);
    const diagnosis = DiagnosisSchema.parse(await res.json());
    expect(diagnosis.evidences.some((e) => e.kind === "answer")).toBe(false);
  });

  it("選択肢に無い文を送ると 400 invalid_answers", async () => {
    const res = await post(makeApp(), {
      answers: [{ questionId: "q_interest_area", answerText: "宇宙" }],
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_answers");
  });

  it("新しい ID の答えが ev_answer_<名前> の根拠になる（選ぶ形）", async () => {
    const res = await post(makeApp(), {
      answers: [{ questionId: "q_event_style", answerText: "人と作るハッカソン" }],
    });
    expect(res.status).toBe(201);
    const d = DiagnosisSchema.parse(await res.json());
    expect(d.evidences.find((e) => e.kind === "answer")?.id).toBe("ev_answer_event_style");
  });

  it("知らない questionId は 400", async () => {
    const res = await post(makeApp(), { answers: [{ questionId: "q_nothing", answerText: "あ" }] });
    expect(res.status).toBe(400);
  });

  it("空の答え・長すぎる答えは 400", async () => {
    const empty = await post(makeApp(), {
      answers: [{ questionId: "q_best_work", answerText: " " }],
    });
    expect(empty.status).toBe(400);
    const long = await post(makeApp(), {
      answers: [{ questionId: "q_best_work", answerText: "あ".repeat(201) }],
    });
    expect(long.status).toBe(400);
  });

  it("同じ問いに 2 回答えると 400", async () => {
    const a = { questionId: "q_interest_area", answerText: "Web" };
    expect((await post(makeApp(), { answers: [a, a] })).status).toBe(400);
  });
});

describe("checkAnswers（選ぶ形）", () => {
  const choice = {
    id: "q_time",
    text: "時間",
    answerType: "choice" as const,
    choices: ["短い", "長い"],
  };

  it("選択肢にある答えは通り、無い答えは問題になる", () => {
    expect(checkAnswers([{ questionId: "q_time", answerText: "短い" }], [choice])).toEqual([]);
    expect(checkAnswers([{ questionId: "q_time", answerText: "中くらい" }], [choice])).toHaveLength(
      1,
    );
  });

  it("根拠 ID は問いの ID から決まる", () => {
    expect(answerEvidenceId("q_time")).toBe("ev_answer_time");
    const [evidence] = answersToEvidences(
      [{ questionId: "q_time", answerText: "短い" }],
      [choice],
      NOW,
    );
    expect(evidence?.id).toBe("ev_answer_time");
  });

  it("固定の問いの ID から作った根拠 ID が、すべて別々", () => {
    const ids = QUESTIONS.map((q) => answerEvidenceId(q.id));
    expect(new Set(ids).size).toBe(QUESTIONS.length);
  });
});

describe("住んでいる地方の問い（2026/12/19）", () => {
  it("選択肢は 8 つの地方と「答えない」。選択肢に無い文は弾く", () => {
    const question = QUESTIONS.find((q) => q.id === "q_home_region");
    expect(question?.answerType === "choice" && question.choices).toEqual([
      "北海道",
      "東北",
      "関東",
      "中部",
      "近畿",
      "中国",
      "四国",
      "九州沖縄",
      "答えない",
    ]);
    expect(checkAnswers([{ questionId: "q_home_region", answerText: "東京" }], QUESTIONS)).toEqual([
      "選択肢に無い答え: q_home_region",
    ]);
  });

  it("地方の答えは、根拠にしない（ほめる材料にせず、答えが地方だけなら根拠は 0 件）", () => {
    const evidences = answersToEvidences(
      [
        { questionId: "q_home_region", answerText: "関東" },
        { questionId: "q_interest_area", answerText: "AI" },
      ],
      QUESTIONS,
      "2026-12-19T12:00:00+09:00",
    );
    expect(evidences.map((evidence) => evidence.id)).toEqual([answerEvidenceId("q_interest_area")]);
    expect(
      answersToEvidences(
        [{ questionId: "q_home_region", answerText: "九州沖縄" }],
        QUESTIONS,
        "2026-12-19T12:00:00+09:00",
      ),
    ).toEqual([]);
  });
});
