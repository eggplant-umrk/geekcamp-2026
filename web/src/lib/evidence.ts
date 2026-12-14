import type { Evidence } from "@next-commit/shared";

/** 根拠の種類の、画面に出す名前。 */
export const kindLabels: Record<Evidence["kind"], string> = {
  github_repo: "GitHub",
  article: "記事",
  event_attendance: "イベント参加",
  answer: "質問への回答",
};

/** 根拠の url。無い種類（質問への回答など）は null。 */
export function evidenceUrl(evidence: Evidence): string | null {
  return evidence.kind === "answer" ? null : evidence.url;
}
