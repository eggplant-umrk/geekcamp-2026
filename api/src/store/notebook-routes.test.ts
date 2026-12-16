import {
  type Diagnosis,
  DiagnosisSchema,
  ErrorResponseSchema,
  NotebookSchema,
  SavedPraiseSchema,
} from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import example from "../../../shared/examples/some-activity.json";
import { createApp } from "../app";
import { createDebugAuth } from "../auth";
import { createMemoryStore } from "./index";
import { buildSavedPraise, findSameSavedPraise } from "./notebook";

// メモリの保存だけで確かめる。Drizzle の savePraise / getById は本物の DB では未確認。

const diagnosis: Diagnosis = DiagnosisSchema.parse(example);
const OWNER = diagnosis.userId;
const OTHER = "33333333-3333-4333-8333-333333333333";

function makeApp(userId: string, store = createMemoryStore({ diagnoses: [diagnosis] })) {
  let sequence = 0;
  const app = createApp({
    store,
    auth: createDebugAuth(userId),
    newSavedPraiseId: () => `sp_test_${++sequence}`,
    now: () => "2026-12-12T12:00:00+09:00",
  });
  return { app, store };
}

const postPraise = (app: ReturnType<typeof makeApp>["app"], body: unknown) =>
  app.request("/api/notebook", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("POST /api/notebook と GET /api/notebook", () => {
  it("保存すると 201 で返り、一覧に出る（根拠の写しつき）", async () => {
    const { app } = makeApp(OWNER);
    // 根拠を 2 つ引用しているほめ言葉を選ぶ（根拠の写しが複数入ることも確かめる）。
    const praiseIndex = diagnosis.ai.praises.findIndex((p) => p.evidenceIds.length >= 2);
    expect(praiseIndex).toBeGreaterThanOrEqual(0);
    const res = await postPraise(app, { diagnosisId: diagnosis.id, praiseIndex });
    expect(res.status).toBe(201);
    const saved = SavedPraiseSchema.parse(await res.json());
    expect(saved.id).toBe("sp_test_1");
    expect(saved.diagnosisId).toBe(diagnosis.id);
    expect(saved.praise).toEqual(diagnosis.ai.praises[praiseIndex]);
    expect(saved.evidences.map((e) => e.id)).toEqual(
      diagnosis.ai.praises[praiseIndex]?.evidenceIds,
    );

    const list = NotebookSchema.parse(await (await app.request("/api/notebook")).json());
    expect(list.savedPraises).toEqual([saved]);
  });

  it("同じ点をもう一度保存しても、新しく作らず 200 で今あるものを返す", async () => {
    const { app } = makeApp(OWNER);
    const first = await postPraise(app, { diagnosisId: diagnosis.id, praiseIndex: 0 });
    const second = await postPraise(app, { diagnosisId: diagnosis.id, praiseIndex: 0 });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual(await first.json());
    const list = NotebookSchema.parse(await (await app.request("/api/notebook")).json());
    expect(list.savedPraises).toHaveLength(1);

    // 別の点は別に保存できる。
    const other = await postPraise(app, { diagnosisId: diagnosis.id, praiseIndex: 1 });
    expect(other.status).toBe(201);
    const list2 = NotebookSchema.parse(await (await app.request("/api/notebook")).json());
    expect(list2.savedPraises).toHaveLength(2);
  });

  it("他人の診断のほめた点は 404（保存されない）", async () => {
    const store = createMemoryStore({ diagnoses: [diagnosis] });
    const { app } = makeApp(OTHER, store);
    const res = await postPraise(app, { diagnosisId: diagnosis.id, praiseIndex: 0 });
    expect(res.status).toBe(404);
    ErrorResponseSchema.parse(await res.json());
    const list = await store.getNotebook(OTHER);
    expect(list.savedPraises).toEqual([]);
  });

  it("無い診断の ID・範囲の外の番号は 404、形が壊れた入力は 400", async () => {
    const { app } = makeApp(OWNER);
    const noDiagnosis = await postPraise(app, { diagnosisId: "dg_nothing", praiseIndex: 0 });
    expect(noDiagnosis.status).toBe(404);
    const noPraise = await postPraise(app, { diagnosisId: diagnosis.id, praiseIndex: 99 });
    expect(noPraise.status).toBe(404);
    ErrorResponseSchema.parse(await noPraise.json());
    const negative = await postPraise(app, { diagnosisId: diagnosis.id, praiseIndex: -1 });
    expect(negative.status).toBe(400);
    const missing = await postPraise(app, { diagnosisId: diagnosis.id });
    expect(missing.status).toBe(400);
  });
});

describe("buildSavedPraise / findSameSavedPraise", () => {
  const options = { id: "sp_a", savedAt: "2026-12-12T12:00:00+09:00" };

  it("範囲の外の番号は null", () => {
    expect(buildSavedPraise(diagnosis, diagnosis.ai.praises.length, options)).toBeNull();
  });

  it("同じ診断・同じ文は同じ点。診断か文が違えば別の点", () => {
    const saved = buildSavedPraise(diagnosis, 0, options);
    if (!saved) throw new Error("作れなかった");
    const notebook = { schemaVersion: 1 as const, userId: OWNER, savedPraises: [saved] };
    expect(findSameSavedPraise(notebook, { ...saved, id: "sp_b" })).toEqual(saved);
    expect(findSameSavedPraise(notebook, { ...saved, diagnosisId: "dg_other" })).toBeNull();
    const another = buildSavedPraise(diagnosis, 1, options);
    if (!another) throw new Error("作れなかった");
    expect(findSameSavedPraise(notebook, another)).toBeNull();
  });
});
