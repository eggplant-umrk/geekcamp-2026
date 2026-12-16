import type { Evidence } from "@next-commit/shared";
import { evidenceLabel, evidenceUrl, kindLabels } from "../lib/evidence";

/**
 * ほめ言葉の根拠を並べる。url があれば、新しいタブで開けるリンクにする。
 * newEvidenceIds（前回には無かった根拠の ID）に入っているものには、赤い「NEW」を付ける。
 */
export function EvidenceList({
  evidences,
  newEvidenceIds,
}: {
  evidences: Evidence[];
  newEvidenceIds?: ReadonlySet<string>;
}) {
  return (
    <ul className="list-disc pl-5 text-xs leading-relaxed text-muted-foreground">
      {evidences.map((evidence) => {
        const url = evidenceUrl(evidence);
        return (
          <li key={evidence.id}>
            {newEvidenceIds?.has(evidence.id) && (
              <span className="mr-1.5 rounded-sm bg-signal px-1 py-px align-middle text-[0.625rem] font-black tracking-widest text-white">
                NEW
              </span>
            )}
            根拠（{kindLabels[evidence.kind]}）：
            {url ? (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="-my-3 inline-block py-3 underline"
              >
                {evidenceLabel(evidence)}
              </a>
            ) : (
              evidenceLabel(evidence)
            )}
          </li>
        );
      })}
    </ul>
  );
}
