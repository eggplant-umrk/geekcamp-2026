import {
  type Diagnosis,
  DiagnosisSchema,
  ErrorResponseSchema,
  NotebookSchema,
  QuestionListSchema,
  SavedPraiseSchema,
} from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { createBearerAuth, createFakeAccessTokenVerifier } from "./auth";
import { createFixturePraiseWriter } from "./diagnosis/fixture-praise";
import { createDiagnosisRunner } from "./diagnosis/runner";
import {
  createFixtureActivitySource,
  createFixtureEventSource,
  FIXTURE_LOGINS,
} from "./diagnosis/sources";
import { createMemoryStore } from "./store";

// 端から端までの流れを 1 本で確かめる（ログイン → 質問 → 診断 2 回 → 最新 → ネタ帳）。
// createProductionApp は使わない。理由：ProductionOverrides は db・verifier・githubFetch・now だけで、
// 保存（Drizzle）・書き手（Claude）・イベントの取得を、メモリ・偽物に差し替える口が無い。
// 口を足すと本番の組み立てを変えるので、ここでは createApp に、本番と同じ部品
// （createDiagnosisRunner・createBearerAuth）を偽物の部品でつないで組む。

const USER_ID = "11111111-1111-4111-8111-111111111111";
const TOKEN = "test-token";
const AUTH = { Authorization: `Bearer ${TOKEN}` };
const JSON_HEADERS = { ...AUTH, "Content-Type": "application/json" };

describe("端から端までの流れ", () => {
  it("ログイン → 質問 → 診断（1 回目・2 回目）→ 最新 → ほめた点の保存 → ネタ帳", async () => {
    // 診断のたびに 1 分進む時計（最新の診断は createdAt で決まるため）。
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 11, 13, 3, tick++, 0)).toISOString();

    const store = createMemoryStore();
    let diagnosisSeq = 0;
    let praiseSeq = 0;
    const app = createApp({
      store,
      runner: createDiagnosisRunner({
        activity: createFixtureActivitySource(),
        events: createFixtureEventSource({ fetchedAt: "2026-12-13T00:00:00+09:00" }),
        praiseWriter: createFixturePraiseWriter(),
        store,
        now,
        newId: () => `diag_e2e_${++diagnosisSeq}`,
      }),
      auth: createBearerAuth(createFakeAccessTokenVerifier({ [TOKEN]: USER_ID })),
      newSavedPraiseId: () => `sp_e2e_${++praiseSeq}`,
      now,
    });
    const postDiagnosis = (githubLogin: string, answers: unknown[]) =>
      app.request("/api/diagnoses", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ githubLogin, interests: ["web"], answers }),
      });

    // ログインしていない要求は 401。トークンが違っても 401。
    const noLogin = await app.request("/api/diagnoses/latest");
    expect(noLogin.status).toBe(401);
    expect(ErrorResponseSchema.parse(await noLogin.json()).error.code).toBe("unauthorized");
    const badToken = await app.request("/api/diagnoses/latest", {
      headers: { Authorization: "Bearer wrong" },
    });
    expect(badToken.status).toBe(401);

    // 診断がまだ無いうちは latest が 404。
    expect((await app.request("/api/diagnoses/latest", { headers: AUTH })).status).toBe(404);

    // 質問の一覧。
    const questionsRes = await app.request("/api/questions", { headers: AUTH });
    expect(questionsRes.status).toBe(200);
    const { questions } = QuestionListSchema.parse(await questionsRes.json());
    const first = questions.find((q) => q.id === "q_interest_area");
    const second = questions.find((q) => q.id === "q_best_work");
    if (!first || !second) throw new Error("決まった問いが入っている前提");
    const answers = [
      { questionId: first.id, answerText: "Web" },
      { questionId: second.id, answerText: "学内のもくもく会で作った時間割アプリ" },
    ];

    // 1 回目：1 年生の活動。diff は null。答えが answer の根拠に入る。
    const res1 = await postDiagnosis(FIXTURE_LOGINS.freshman, answers);
    expect(res1.status).toBe(201);
    const diagnosis1: Diagnosis = DiagnosisSchema.parse(await res1.json());
    expect(diagnosis1.id).toBe("diag_e2e_1");
    expect(diagnosis1.userId).toBe(USER_ID);
    expect(diagnosis1.diff).toBeNull();
    const answerEvidences1 = diagnosis1.evidences.filter((e) => e.kind === "answer");
    expect(answerEvidences1.map((e) => e.id)).toEqual([
      `ev_answer_${first.id.replace(/^q_/, "")}`,
      `ev_answer_${second.id.replace(/^q_/, "")}`,
    ]);
    expect(answerEvidences1.map((e) => (e.kind === "answer" ? e.answerText : ""))).toEqual(
      answers.map((a) => a.answerText),
    );

    // 2 回目：活動を 2 年生に変える。diff にレベルの変化と新しい根拠が出る。
    const res2 = await postDiagnosis(FIXTURE_LOGINS.sophomore, answers);
    expect(res2.status).toBe(201);
    const diagnosis2 = DiagnosisSchema.parse(await res2.json());
    expect(diagnosis2.id).toBe("diag_e2e_2");
    const diff = diagnosis2.diff;
    if (!diff) throw new Error("2 回目は diff がある前提");
    expect(diff.previousDiagnosisId).toBe(diagnosis1.id);
    expect(diff.previousLevel).toBe(diagnosis1.level.level);
    expect(diff.levelChange).toBe(diagnosis2.level.level - diagnosis1.level.level);
    expect(diff.levelChange).toBeGreaterThanOrEqual(0);
    expect(diff.countsDelta.articles).toBeGreaterThan(0);
    expect(diff.newEvidenceIds.length).toBeGreaterThan(0);
    // 同じ答えの根拠 ID は同じなので、新しい根拠には入らない。
    expect(diff.newEvidenceIds.some((id) => id.startsWith("ev_answer_"))).toBe(false);
    for (const id of diff.newEvidenceIds) {
      expect(diagnosis2.evidences.some((e) => e.id === id)).toBe(true);
    }

    // latest は 2 回目。
    const latestRes = await app.request("/api/diagnoses/latest", { headers: AUTH });
    expect(latestRes.status).toBe(200);
    expect(DiagnosisSchema.parse(await latestRes.json()).id).toBe(diagnosis2.id);

    // ほめた点を保存（201）。もう一度は 200 で、増えない。
    const saveBody = JSON.stringify({ diagnosisId: diagnosis2.id, praiseIndex: 0 });
    const save1 = await app.request("/api/notebook", {
      method: "POST",
      headers: JSON_HEADERS,
      body: saveBody,
    });
    expect(save1.status).toBe(201);
    const saved1 = SavedPraiseSchema.parse(await save1.json());
    expect(saved1.diagnosisId).toBe(diagnosis2.id);
    const save2 = await app.request("/api/notebook", {
      method: "POST",
      headers: JSON_HEADERS,
      body: saveBody,
    });
    expect(save2.status).toBe(200);
    expect(SavedPraiseSchema.parse(await save2.json()).id).toBe(saved1.id);

    // ネタ帳には 1 件だけ。
    const notebookRes = await app.request("/api/notebook", { headers: AUTH });
    expect(notebookRes.status).toBe(200);
    const notebook = NotebookSchema.parse(await notebookRes.json());
    expect(notebook.userId).toBe(USER_ID);
    expect(notebook.savedPraises).toHaveLength(1);
    expect(notebook.savedPraises[0]?.id).toBe(saved1.id);
  });
});
