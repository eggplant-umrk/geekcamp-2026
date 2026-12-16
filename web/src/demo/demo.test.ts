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
/** 見本の診断の回数。1 年生は 3 回（Lv1 → Lv2 → Lv3）、2 年生は 2 回（Lv3 → Lv4）。 */
const rounds: Record<DemoPersona, number> = { freshman: 3, sophomore: 2 };
const levels: Record<DemoPersona, number[]> = { freshman: [1, 2, 3], sophomore: [3, 4] };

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
  it("1 年生は 3 回、2 年生は 2 回ぶん入っていて、どれも Zod を通る", () => {
    expect(freshmanData.diagnoses).toHaveLength(rounds.freshman);
    expect(sophomoreData.diagnoses).toHaveLength(rounds.sophomore);
    for (const data of [freshmanData, sophomoreData]) {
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

describe("次の診断で差分が出る", () => {
  for (const persona of personas) {
    it(`${persona}：1 回目は diff が null、2 回目以降は前回との差分とレベルの増加がある`, () => {
      const all = loadDemoDiagnoses(persona);
      expect(all.map((item) => item.level.level)).toEqual(levels[persona]);
      expect(all[0]?.diff).toBeNull();
      for (let i = 1; i < all.length; i += 1) {
        const diff = all[i]?.diff;
        expect(diff?.previousDiagnosisId).toBe(all[i - 1]?.id);
        expect(diff?.previousLevel).toBe(all[i - 1]?.level.level);
        expect(diff?.levelChange).toBe(1);
        expect(diff?.newEvidenceIds.length).toBeGreaterThan(0);
      }

      const backend = createDemoBackend({ persona, step: 1 });
      expect(backend.latestDiagnosis().id).toBe(all[0]?.id);
      for (let i = 1; i < all.length; i += 1) {
        expect(backend.runDiagnosis().id).toBe(all[i]?.id);
        expect(backend.latestDiagnosis().diff).not.toBeNull();
      }
      // 最後の回の次は無い。同じものが返る。
      expect(backend.runDiagnosis().id).toBe(all.at(-1)?.id);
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

    it(`${persona}：step を付けない（全部済み）と、各回のほめ言葉が 1 つずつ保存済み`, () => {
      const backend = createDemoBackend(parseDemoOptions(`?demo=${persona}`));
      const saved = NotebookSchema.parse(backend.notebook()).savedPraises;
      expect(saved).toHaveLength(rounds[persona]);
      expect(saved.map((item) => item.diagnosisId)).toEqual(
        loadDemoDiagnoses(persona).map((item) => item.id),
      );
    });
  }

  it("まだ診断していない回のほめ言葉は保存できない", () => {
    const backend = createDemoBackend({ persona: "freshman", step: 1 });
    const third = loadDemoDiagnoses("freshman")[2];
    expect(() => backend.savePraise(third?.id ?? "", 0)).toThrow();
    const second = loadDemoDiagnoses("freshman")[1];
    expect(() => backend.savePraise(second?.id ?? "", 0)).toThrow();
  });

  it("1 年生は途中の段階（step=2）から始めると、2 回目が最新で、ネタ帳は空", () => {
    const backend = createDemoBackend({ persona: "freshman", step: 2 });
    expect(backend.latestDiagnosis().level.level).toBe(2);
    expect(NotebookSchema.parse(backend.notebook()).savedPraises).toHaveLength(0);
  });
});

describe("まだ 1 回も診断していない状態（step=0）", () => {
  for (const persona of personas) {
    it(`${persona}：診断は無く、1 回目は diff が null、次からレベルが 1 つずつ上がる`, () => {
      const all = loadDemoDiagnoses(persona);
      const first = all[0];
      const backend = createDemoBackend({ persona, step: 0 });
      expect(() => backend.latestDiagnosis()).toThrow(ApiError);
      expect(isNotFound(catchError(() => backend.latestDiagnosis()))).toBe(true);
      expect(NotebookSchema.parse(backend.notebook()).savedPraises).toHaveLength(0);
      expect(() => backend.savePraise(first?.id ?? "", 0)).toThrow();

      const one = backend.runDiagnosis();
      expect(one.id).toBe(first?.id);
      expect(one.level.level).toBe(levels[persona][0]);
      expect(one.diff).toBeNull();
      for (let i = 1; i < all.length; i += 1) {
        const next = backend.runDiagnosis();
        expect(next.id).toBe(all[i]?.id);
        expect(next.diff?.previousLevel).toBe(levels[persona][i - 1]);
        expect(next.level.level).toBe(levels[persona][i]);
      }
    });
  }
});

describe("URL の読み方", () => {
  it("?demo=sophomore・&step=1 を読み、それ以外は freshman・3（全部済み）", () => {
    expect(parseDemoOptions("?demo=sophomore&step=1")).toEqual({ persona: "sophomore", step: 1 });
    expect(parseDemoOptions("?demo=freshman&step=0")).toEqual({ persona: "freshman", step: 0 });
    expect(parseDemoOptions("?demo=freshman&step=2")).toEqual({ persona: "freshman", step: 2 });
    expect(parseDemoOptions("?demo=freshman&step=3")).toEqual({ persona: "freshman", step: 3 });
    expect(parseDemoOptions("?demo=freshman")).toEqual({ persona: "freshman", step: 3 });
    expect(parseDemoOptions("")).toEqual({ persona: "freshman", step: 3 });
    expect(parseDemoOptions("?demo=x&step=9")).toEqual({ persona: "freshman", step: 3 });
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
