import type { Evidence } from "@next-commit/shared";
import { evidenceLabel, evidenceUrl, kindLabels } from "@/lib/evidence";

/** ほめ言葉の根拠を並べる。url があれば、新しいタブで開けるリンクにする。 */
export function EvidenceList({ evidences }: { evidences: Evidence[] }) {
  return (
    <ul className="list-disc pl-5 text-xs leading-relaxed text-muted-foreground">
      {evidences.map((evidence) => {
        const url = evidenceUrl(evidence);
        return (
          <li key={evidence.id}>
            根拠（{kindLabels[evidence.kind]}）：
            {url ? (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="-my-3 inline-block min-h-11 min-w-11 py-3 underline"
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
