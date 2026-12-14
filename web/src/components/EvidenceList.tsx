import type { Evidence } from "@next-commit/shared";

const kindLabels: Record<Evidence["kind"], string> = {
  github_repo: "GitHub",
  article: "記事",
  event_attendance: "イベント参加",
  answer: "質問への回答",
};

/** 根拠の url。無い種類（質問への回答など）は null。 */
function evidenceUrl(evidence: Evidence): string | null {
  return evidence.kind === "answer" ? null : evidence.url;
}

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
              <a href={url} target="_blank" rel="noopener noreferrer" className="underline">
                {evidence.title}
              </a>
            ) : (
              evidence.title
            )}
          </li>
        );
      })}
    </ul>
  );
}
