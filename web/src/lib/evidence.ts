import type { Evidence } from "@next-commit/shared";
import { safeHttpUrl } from "./safeUrl";

/** 根拠の種類の、画面に出す名前。 */
export const kindLabels: Record<Evidence["kind"], string> = {
  github_repo: "GitHub",
  article: "記事",
  event_attendance: "イベント参加",
  answer: "質問への回答",
  self_report: "本人の答え",
};

/** 根拠の url。無い種類（質問への回答など）は null。 */
export function evidenceUrl(evidence: Evidence): string | null {
  // http と https だけをリンクにする（それ以外は文字だけで出す）。
  return evidence.kind === "answer" || evidence.kind === "self_report"
    ? null
    : safeHttpUrl(evidence.url);
}

/**
 * 根拠の、画面に出す題。質問への回答は、問いの文の後ろの（…）や（…）の説明を削って短くする。
 * 根拠のデータそのものは変えない。削ると空になるときは、もとの文を返す。
 */
export function evidenceLabel(evidence: Evidence): string {
  if (evidence.kind !== "answer" && evidence.kind !== "self_report") return evidence.title;
  const short = evidence.title.replace(/[（(][^）)]*[）)]/g, "").trim();
  return short === "" ? evidence.title : short;
}
