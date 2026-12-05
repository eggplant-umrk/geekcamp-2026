import type { Evidence } from "@next-commit/shared";

const kindLabels: Record<Evidence["kind"], string> = {
  github_repo: "GitHub",
  article: "記事",
  event_attendance: "イベント参加",
  answer: "質問への回答",
};

/** ほめ言葉の根拠を並べる。 */
export function EvidenceList({ evidences }: { evidences: Evidence[] }) {
  return (
    <ul className="list-disc pl-5 text-sm text-muted-foreground">
      {evidences.map((evidence) => (
        <li key={evidence.id}>
          根拠（{kindLabels[evidence.kind]}）：{evidence.title}
        </li>
      ))}
    </ul>
  );
}
