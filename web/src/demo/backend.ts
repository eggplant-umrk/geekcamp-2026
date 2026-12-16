import type { Diagnosis, Notebook, QuestionList, SavedPraise } from "@next-commit/shared";
import {
  DiagnosisSchema,
  NotebookSchema,
  QuestionListSchema,
  SavedPraiseSchema,
} from "@next-commit/shared";
import { ApiError } from "../api/errors";
import freshmanData from "./freshman.json" with { type: "json" };
import questionsData from "./questions.json" with { type: "json" };
import sophomoreData from "./sophomore.json" with { type: "json" };

// 発表用の「デモの見本モード」の中身。外へは問い合わせず、見本の 2 人で
// 1 回目の診断 → 次の診断（差分が出る）→ ネタ帳に保存 → 一覧、を見せる。
// 1 年生は 3 回（Lv1 → Lv2 → Lv3）、2 年生は 2 回（Lv3 → Lv4）。
// 見本はすべて shared の Zod を通してから使う。

export type DemoPersona = "freshman" | "sophomore";
/** 何回目の診断まで済んでいるか。0 = まだ 1 回も無い、1・2・3 = その回まで済み。
 * 付けないときは「全部済み」（3。診断の回数より大きいときは最後の回まで）。 */
export type DemoStep = 0 | 1 | 2 | 3;

export interface DemoOptions {
  persona: DemoPersona;
  step: DemoStep;
}

/**
 * URL の ?～ から見本の 2 人と段階を決める。
 * ?demo=freshman|sophomore、&step=0|1|2|3（付けなければ全部済み = 3）。
 */
export function parseDemoOptions(search: string): DemoOptions {
  const params = new URLSearchParams(search);
  const persona: DemoPersona = params.get("demo") === "sophomore" ? "sophomore" : "freshman";
  const value = params.get("step");
  const step: DemoStep = value === "0" ? 0 : value === "1" ? 1 : value === "2" ? 2 : 3;
  return { persona, step };
}

/** 見本の診断を、shared の形で確かめて返す（1 回目から順）。 */
export function loadDemoDiagnoses(persona: DemoPersona): Diagnosis[] {
  const data = persona === "sophomore" ? sophomoreData : freshmanData;
  return data.diagnoses.map((diagnosis) => DiagnosisSchema.parse(diagnosis));
}

/** 見本の質問の一覧（GET /api/questions と同じ形）。 */
export function loadDemoQuestions(): QuestionList {
  return QuestionListSchema.parse(questionsData);
}

export interface DemoBackend {
  /** いちばん新しい診断。まだ 1 回も診断していなければ、404 not_found の ApiError を投げる。 */
  latestDiagnosis(): Diagnosis;
  /** 次の診断を走らせる。最後の回まで済んでいれば、いちばん新しい診断をそのまま返す。 */
  runDiagnosis(): Diagnosis;
  /** 済んでいる診断のほめ言葉を、ネタ帳に保存する。同じものは重ねない。 */
  savePraise(diagnosisId: string, praiseIndex: number): SavedPraise;
  notebook(): Notebook;
  questions(): QuestionList;
}

/** 見本の裏側を作る。状態はこの関数の中（メモリ）だけ。 */
export function createDemoBackend(options: DemoOptions): DemoBackend {
  const diagnoses = loadDemoDiagnoses(options.persona);
  const first = diagnoses[0];
  if (!first) throw new Error("見本の診断が空");
  let done = Math.min(options.step, diagnoses.length);
  const saved: SavedPraise[] = [];

  const finished = () => diagnoses.slice(0, done);
  function latest(): Diagnosis {
    const diagnosis = finished().at(-1);
    // 本物の api と同じ。診断がまだ無い人には 404 not_found が返る。
    if (!diagnosis) throw new ApiError("見つかりませんでした。", 404, "not_found");
    return diagnosis;
  }

  function savePraise(diagnosisId: string, praiseIndex: number): SavedPraise {
    const diagnosis = finished().find((item) => item.id === diagnosisId);
    const praise = diagnosis?.ai.praises[praiseIndex];
    if (!diagnosis || !praise) throw new Error("保存するほめ言葉が見つからない");
    const existing = saved.find(
      (item) => item.diagnosisId === diagnosis.id && item.praise.text === praise.text,
    );
    if (existing) return existing;
    const item = SavedPraiseSchema.parse({
      id: `sp_${saved.length + 1}`,
      diagnosisId: diagnosis.id,
      savedAt: diagnosis.createdAt,
      praise,
      evidences: praise.evidenceIds.flatMap(
        (id) => diagnosis.evidences.find((evidence) => evidence.id === id) ?? [],
      ),
    });
    saved.push(item);
    return item;
  }

  // 全部済んだ状態から始めるときは、各回の 1 つ目のほめ言葉を保存してある状態にする。
  if (done === diagnoses.length) {
    for (const diagnosis of diagnoses) savePraise(diagnosis.id, 0);
  }

  return {
    latestDiagnosis: latest,
    runDiagnosis() {
      if (done < diagnoses.length) done += 1;
      return latest();
    },
    savePraise,
    notebook() {
      return NotebookSchema.parse({
        schemaVersion: 1,
        userId: first.userId,
        savedPraises: saved,
      });
    },
    questions: loadDemoQuestions,
  };
}

/** 取得の関数の形で包む。画面が使う web/src/api/client.ts と同じ名前・同じ戻り値。 */
export function createDemoFetchers(backend: DemoBackend) {
  return {
    fetchLatestDiagnosis: async (): Promise<Diagnosis> => backend.latestDiagnosis(),
    fetchNotebook: async (): Promise<Notebook> => backend.notebook(),
    fetchQuestions: async (): Promise<QuestionList> => backend.questions(),
    createDiagnosis: async (): Promise<Diagnosis> => backend.runDiagnosis(),
    savePraise: async (diagnosisId: string, praiseIndex: number): Promise<SavedPraise> =>
      backend.savePraise(diagnosisId, praiseIndex),
  };
}
