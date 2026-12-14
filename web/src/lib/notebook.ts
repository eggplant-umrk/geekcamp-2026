import { type Evidence, EvidenceSchema, type SavedPraise } from "@next-commit/shared";
import { evidenceUrl, kindLabels } from "./evidence";

// ネタ帳の数える・絞る・日付の計算は、ここのコードでやる。

/** 根拠の種類の一覧（shared の形から作る）。 */
export const EVIDENCE_KINDS: Evidence["kind"][] = EvidenceSchema.options.map(
  (option) => option.shape.kind.value,
);

export type KindFilter = Evidence["kind"] | "all";

/** 保存したほめ言葉が、その種類の根拠を持つか。 */
export function matchesKind(saved: SavedPraise, filter: KindFilter): boolean {
  return filter === "all" || saved.evidences.some((evidence) => evidence.kind === filter);
}

/** その絞り込みに当たる数。1 つのほめ言葉は、同じ種類の根拠が複数あっても 1 と数える。 */
export function countByKind(list: SavedPraise[], filter: KindFilter): number {
  return list.filter((saved) => matchesKind(saved, filter)).length;
}

const NEW_DAYS = 3;

/** 保存して 3 日以内か。 */
export function isNewPraise(savedAt: string, now: number): boolean {
  return now - Date.parse(savedAt) <= NEW_DAYS * 24 * 60 * 60 * 1000;
}

/** クリップボードに入れる文。ほめ言葉と、根拠の種類・題名・url。 */
export function praiseCopyText(saved: SavedPraise): string {
  const lines = saved.evidences.map((evidence) => {
    const url = evidenceUrl(evidence);
    return `- ${kindLabels[evidence.kind]}：${evidence.title}${url ? ` ${url}` : ""}`;
  });
  return [saved.praise.text, "", "根拠", ...lines].join("\n");
}
