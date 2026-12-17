import type { Diagnosis, Notebook, SavedPraise } from "@next-commit/shared";
import { findSameSavedPraise, type SavePraiseResult } from "./notebook";

// 保存の口。DB はまだつながない。道に要る分だけ持つ。

export interface DiagnosisStore {
  /** 利用者のいちばん新しい診断。無ければ null。 */
  getLatest(userId: string): Promise<Diagnosis | null>;
  /** 診断を保存する。同じ ID の診断が既にあれば、何もしない。 */
  save(diagnosis: Diagnosis): Promise<void>;
  /** 利用者の話せるネタ帳。無ければ空のネタ帳を返す。 */
  getNotebook(userId: string): Promise<Notebook>;
  /** その利用者の診断を ID で読む。他人の診断・無い ID は null（他人のものは見せない）。 */
  getById(userId: string, diagnosisId: string): Promise<Diagnosis | null>;
  /**
   * ほめた点をネタ帳に保存する。同じ点（同じ診断・同じほめた文）が既にあれば、
   * 新しく作らずに今あるものを返す（created: false）。
   */
  savePraise(userId: string, saved: SavedPraise): Promise<SavePraiseResult>;
}

export interface MemoryStoreSeed {
  diagnoses?: Diagnosis[];
  notebooks?: Notebook[];
}

/** メモリで持つ保存。再起動すると消える。 */
export function createMemoryStore(seed: MemoryStoreSeed = {}): DiagnosisStore {
  const diagnoses = new Map<string, Diagnosis[]>();
  const notebooks = new Map<string, Notebook>();
  const emptyNotebook = (userId: string): Notebook => ({
    schemaVersion: 1,
    userId,
    savedPraises: [],
  });

  const add = (diagnosis: Diagnosis) => {
    diagnoses.set(diagnosis.userId, [...(diagnoses.get(diagnosis.userId) ?? []), diagnosis]);
  };
  for (const diagnosis of seed.diagnoses ?? []) add(diagnosis);
  for (const notebook of seed.notebooks ?? []) notebooks.set(notebook.userId, notebook);

  return {
    async getLatest(userId) {
      const list = diagnoses.get(userId) ?? [];
      // createdAt はオフセット付きなので、Date にして比べる。
      let latest: Diagnosis | null = null;
      for (const item of list) {
        if (!latest || Date.parse(item.createdAt) >= Date.parse(latest.createdAt)) latest = item;
      }
      return latest;
    },
    async save(diagnosis) {
      // 送り直しで同じ診断をもう一度返すときは、入れ直さない。
      const same = (diagnoses.get(diagnosis.userId) ?? []).some((item) => item.id === diagnosis.id);
      if (!same) add(diagnosis);
    },
    async getNotebook(userId) {
      return notebooks.get(userId) ?? emptyNotebook(userId);
    },
    async getById(userId, diagnosisId) {
      return (diagnoses.get(userId) ?? []).find((item) => item.id === diagnosisId) ?? null;
    },
    async savePraise(userId, saved) {
      const notebook = notebooks.get(userId) ?? emptyNotebook(userId);
      const same = findSameSavedPraise(notebook, saved);
      if (same) return { saved: same, created: false };
      notebooks.set(userId, { ...notebook, savedPraises: [...notebook.savedPraises, saved] });
      return { saved, created: true };
    },
  };
}
