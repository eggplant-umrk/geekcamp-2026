import type { Diagnosis, Notebook } from "@next-commit/shared";

// 保存の口。DB はまだつながない。道に要る分だけ持つ。

export interface DiagnosisStore {
  /** 利用者のいちばん新しい診断。無ければ null。 */
  getLatest(userId: string): Promise<Diagnosis | null>;
  /** 診断を保存する。 */
  save(diagnosis: Diagnosis): Promise<void>;
  /** 利用者の話せるネタ帳。無ければ空のネタ帳を返す。 */
  getNotebook(userId: string): Promise<Notebook>;
}

export interface MemoryStoreSeed {
  diagnoses?: Diagnosis[];
  notebooks?: Notebook[];
}

/** メモリで持つ保存。再起動すると消える。 */
export function createMemoryStore(seed: MemoryStoreSeed = {}): DiagnosisStore {
  const diagnoses = new Map<string, Diagnosis[]>();
  const notebooks = new Map<string, Notebook>();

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
      add(diagnosis);
    },
    async getNotebook(userId) {
      return notebooks.get(userId) ?? { schemaVersion: 1, userId, savedPraises: [] };
    },
  };
}
