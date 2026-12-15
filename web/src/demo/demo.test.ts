import {
  DiagnosisSchema,
  NotebookSchema,
  QuestionListSchema,
  SavedPraiseSchema,
} from "@next-commit/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, isNotFound } from "../api/errors";
import { parseApiMode } from "../api/mode";
import {
  createDemoBackend,
  createDemoFetchers,
  type DemoPersona,
  loadDemoDiagnoses,
  loadDemoQuestions,
  parseDemoOptions,
} from "./backend";
import freshmanData from "./freshman.json" with { type: "json" };
import sophomoreData from "./sophomore.json" with { type: "json" };

const personas: DemoPersona[] = ["freshman", "sophomore"];

function catchError(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("見本のデータが shared の形に合う", () => {
  it("2 人とも、診断が 2 回ぶん入っていて Zod を通る", () => {
    for (const data of [freshmanData, sophomoreData]) {
      expect(data.diagnoses).toHaveLength(2);
      for (const diagnosis of data.diagnoses) {
        const result = DiagnosisSchema.safeParse(diagnosis);
        expect(result.error?.issues).toBeUndefined();
        expect(result.success).toBe(true);
      }
    }
  });

  it("2 人の login は api/ の見本と同じで、userId が別々", () => {
    expect(freshmanData.githubLogin).toBe("example-freshman");
    expect(sophomoreData.githubLogin).toBe("example-sophomore");
    const [a] = loadDemoDiagnoses("freshman");
    const [b] = loadDemoDiagnoses("sophomore");
    expect(a?.userId).not.toBe(b?.userId);
  });

  it("質問の一覧が QuestionListSchema を通る", () => {
    expect(QuestionListSchema.safeParse(loadDemoQuestions()).success).toBe(true);
  });
});

describe("2 回目の診断で差分が出る", () => {
  for (const persona of personas) {
    it(`${persona}：1 回目は diff が null、2 回目は前回との差分とレベルの増加がある`, () => {
      const [first, second] = loadDemoDiagnoses(persona);
      expect(first?.diff).toBeNull();
      expect(second?.diff?.previousDiagnosisId).toBe(first?.id);
      expect(second?.diff?.levelChange).toBeGreaterThan(0);
      expect(second?.diff?.newEvidenceIds.length).toBeGreaterThan(0);

      const backend = createDemoBackend({ persona, step: 1 });
      expect(backend.latestDiagnosis().id).toBe(first?.id);
      const next = backend.runDiagnosis();
      expect(next.id).toBe(second?.id);
      expect(backend.latestDiagnosis().diff).not.toBeNull();
      // 3 回目は無い。同じものが返る。
      expect(backend.runDiagnosis().id).toBe(second?.id);
    });
  }
});

describe("保存したものが一覧に出る", () => {
  for (const persona of personas) {
    it(`${persona}：1 回目から始めると空。保存すると一覧に出て、重ならない`, () => {
      const backend = createDemoBackend({ persona, step: 1 });
      expect(backend.notebook().savedPraises).toHaveLength(0);

      const first = backend.latestDiagnosis();
      const saved = backend.savePraise(first.id, 0);
      backend.savePraise(first.id, 0);
      let notebook = NotebookSchema.parse(backend.notebook());
      expect(notebook.savedPraises).toHaveLength(1);
      expect(notebook.savedPraises[0]?.praise.text).toBe(first.ai.praises[0]?.text);
      expect(notebook.savedPraises[0]?.id).toBe(saved.id);

      const second = backend.runDiagnosis();
      backend.savePraise(second.id, 1);
      notebook = NotebookSchema.parse(backend.notebook());
      expect(notebook.savedPraises.map((item) => item.diagnosisId)).toEqual([first.id, second.id]);
      expect(notebook.userId).toBe(second.userId);
    });

    it(`${persona}：2 回目まで済んだ状態から始めると、保存済みが 2 つ入っている`, () => {
      const backend = createDemoBackend({ persona, step: 2 });
      expect(NotebookSchema.parse(backend.notebook()).savedPraises).toHaveLength(2);
    });
  }

  it("まだ診断していない回のほめ言葉は保存できない", () => {
    const backend = createDemoBackend({ persona: "freshman", step: 1 });
    const second = loadDemoDiagnoses("freshman")[1];
    expect(() => backend.savePraise(second?.id ?? "", 0)).toThrow();
  });
});

describe("まだ 1 回も診断していない状態（step=0）", () => {
  for (const persona of personas) {
    it(`${persona}：診断は無く、1 回目は diff が null、2 回目でレベルが上がる`, () => {
      const [first, second] = loadDemoDiagnoses(persona);
      const backend = createDemoBackend({ persona, step: 0 });
      expect(() => backend.latestDiagnosis()).toThrow(ApiError);
      expect(isNotFound(catchError(() => backend.latestDiagnosis()))).toBe(true);
      expect(NotebookSchema.parse(backend.notebook()).savedPraises).toHaveLength(0);
      expect(() => backend.savePraise(first?.id ?? "", 0)).toThrow();

      const one = backend.runDiagnosis();
      expect(one.id).toBe(first?.id);
      expect(one.level.level).toBe(1);
      expect(one.diff).toBeNull();
      const two = backend.runDiagnosis();
      expect(two.id).toBe(second?.id);
      expect(two.diff?.previousLevel).toBe(1);
      expect(two.level.level).toBe(2);
    });
  }
});

describe("URL の読み方", () => {
  it("?demo=sophomore・&step=1 を読み、それ以外は freshman・2", () => {
    expect(parseDemoOptions("?demo=sophomore&step=1")).toEqual({ persona: "sophomore", step: 1 });
    expect(parseDemoOptions("?demo=freshman&step=0")).toEqual({ persona: "freshman", step: 0 });
    expect(parseDemoOptions("?demo=freshman")).toEqual({ persona: "freshman", step: 2 });
    expect(parseDemoOptions("")).toEqual({ persona: "freshman", step: 2 });
    expect(parseDemoOptions("?demo=x&step=9")).toEqual({ persona: "freshman", step: 2 });
  });

  it("VITE_API_MODE=demo を読む（ほかは今までどおり）", () => {
    expect(parseApiMode("demo")).toBe("demo");
    expect(parseApiMode("api")).toBe("api");
    expect(parseApiMode(undefined)).toBe("mock");
  });
});

describe("demo のとき fetch を呼ばない（client.ts の 3 つの関数）", () => {
  it("fetchQuestions・createDiagnosis・savePraise が見本を返し、fetch は呼ばれない", async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("demo で fetch が呼ばれた");
    });
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubEnv("VITE_API_MODE", "demo");
    vi.resetModules();
    const client = await import("../api/client");

    expect(QuestionListSchema.safeParse(await client.fetchQuestions()).success).toBe(true);
    const diagnosis = await client.createDiagnosis({ githubLogin: "x", interests: [] });
    expect(DiagnosisSchema.safeParse(diagnosis).success).toBe(true);
    const saved = await client.savePraise({ diagnosisId: diagnosis.id, praiseIndex: 0 });
    expect(SavedPraiseSchema.safeParse(saved).success).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});

describe("demo のとき fetch を呼ばない", () => {
  it("取得の関数を全部呼んでも、fetch は 1 回も呼ばれない", async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("demo で fetch が呼ばれた");
    });
    vi.stubGlobal("fetch", fetchSpy);
    const fetchers = createDemoFetchers(createDemoBackend({ persona: "sophomore", step: 1 }));

    const first = await fetchers.fetchLatestDiagnosis();
    expect(DiagnosisSchema.safeParse(first).success).toBe(true);
    const second = await fetchers.createDiagnosis();
    expect(second.diff).not.toBeNull();
    await fetchers.savePraise(second.id, 0);
    const notebook = await fetchers.fetchNotebook();
    expect(NotebookSchema.safeParse(notebook).success).toBe(true);
    expect(notebook.savedPraises).toHaveLength(1);
    expect(QuestionListSchema.safeParse(await fetchers.fetchQuestions()).success).toBe(true);

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
