import {
  type Diagnosis,
  type Notebook,
  type SavedPraise,
  SavedPraiseSchema,
} from "@next-commit/shared";

// ネタ帳に入れる処理の、DB にもメモリにも関係ない部分（純粋な関数）。

/**
 * 診断のほめた点から、保存する形を作る。
 * 根拠は、そのほめた点が引用した ID の分だけを診断から写す（保存したときの写し）。
 * 番号が範囲の外なら null。
 */
export function buildSavedPraise(
  diagnosis: Diagnosis,
  praiseIndex: number,
  options: { id: string; savedAt: string },
): SavedPraise | null {
  const praise = diagnosis.ai.praises[praiseIndex];
  if (!praise) return null;
  const evidences = praise.evidenceIds.flatMap((id) => {
    const found = diagnosis.evidences.find((evidence) => evidence.id === id);
    return found ? [found] : [];
  });
  return SavedPraiseSchema.parse({
    id: options.id,
    diagnosisId: diagnosis.id,
    savedAt: options.savedAt,
    praise,
    evidences,
  });
}

/**
 * 「同じ点」の決め方：同じ診断で、ほめた文（text）が同じなら同じ点。
 * 保存した形に番号は持たないので、番号ではなく文で比べる。
 * 同じ診断の中で同じ文が 2 つあっても、同じ点として 1 つにまとまる（困らない）。
 */
export function findSameSavedPraise(
  notebook: Notebook,
  candidate: SavedPraise,
): SavedPraise | null {
  return (
    notebook.savedPraises.find(
      (saved) =>
        saved.diagnosisId === candidate.diagnosisId && saved.praise.text === candidate.praise.text,
    ) ?? null
  );
}

/** 保存の結果。created が false なら、もとからあったものを返している。 */
export interface SavePraiseResult {
  saved: SavedPraise;
  created: boolean;
}
