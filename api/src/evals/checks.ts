import type { AiOutput, Evidence } from "@next-commit/shared";
import type { PraiseInput } from "../ai/praise";

// AI の出力の確かめ（純粋な関数）。落ちたものの名前を返す。

export type CheckName = "citedIdsExist" | "hasPraise" | "nextActionsCount" | "japaneseOnly";

export type CheckResult = {
  ok: boolean;
  /** 落ちた確かめ。 */
  failed: CheckName[];
  /** 落ちた理由（人が読む）。 */
  details: string[];
};

/** 英字が混じってよい決まった言葉（サービス名など）。大文字小文字は区別しない。 */
export const ALLOWED_LATIN_WORDS = [
  "GitHub",
  "Zenn",
  "Qiita",
  "connpass",
  "README",
  "Git",
  "Claude",
];

/** 英字の割合の上限。日本語の文字と英字（根拠 ID・URL・固有名詞・コードの名前を除く）のうち。 */
export const MAX_LATIN_RATIO = 0.3;

const JAPANESE = /[぀-ゟ゠-ヿ一-鿿々ー]/gu;
const LATIN = /[A-Za-z]/g;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 入力の中の固有名詞（題名・リポジトリ名・言語・イベント名・タグ）。 */
export function collectProperNouns(
  input: Pick<PraiseInput, "evidences" | "eventCandidates">,
): string[] {
  const nouns: string[] = [...ALLOWED_LATIN_WORDS];
  for (const evidence of input.evidences) {
    nouns.push(evidence.title);
    if (evidence.kind === "github_repo") {
      nouns.push(evidence.repoFullName, ...evidence.repoFullName.split("/"), ...evidence.languages);
    }
  }
  for (const event of input.eventCandidates) {
    nouns.push(event.title, ...event.tags);
  }
  // 長いものから消す（短い語が先に消えて、長い語が崩れないように）。
  return [...new Set(nouns.map((noun) => noun.trim()).filter((noun) => noun.length > 0))].sort(
    (a, b) => b.length - a.length,
  );
}

/**
 * 英字を除いて数える前に、主にならないものを消す。
 * 消すもの：URL・根拠 ID・イベント ID・`コード`・入力にある固有名詞。
 */
export function stripAllowedLatin(text: string, properNouns: string[]): string {
  let out = text
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b(?:ev|evt)_[a-z0-9_]+\b/gi, " ")
    .replace(/`[^`]*`/g, " ");
  for (const noun of properNouns) {
    out = out.replace(new RegExp(escapeRegExp(noun), "gi"), " ");
  }
  return out;
}

/** 1 つの文が日本語か。日本語の文字が 1 つ以上あり、英字の割合が上限以下。 */
export function isJapaneseText(text: string, properNouns: string[]): boolean {
  const stripped = stripAllowedLatin(text, properNouns);
  const japanese = stripped.match(JAPANESE)?.length ?? 0;
  const latin = stripped.match(LATIN)?.length ?? 0;
  if (japanese === 0) return false;
  return latin / (latin + japanese) <= MAX_LATIN_RATIO;
}

/** 出力の文を、場所の名前つきで全部集める。 */
export function collectTexts(output: AiOutput): Array<{ where: string; text: string }> {
  return [
    ...output.praises.map((p, i) => ({ where: `praises[${i}].text`, text: p.text })),
    ...output.gaps.map((g, i) => ({ where: `gaps[${i}].text`, text: g.text })),
    ...output.nextActions.flatMap((a, i) => [
      { where: `nextActions[${i}].title`, text: a.title },
      { where: `nextActions[${i}].detail`, text: a.detail },
    ]),
    ...output.recommendedEvents.map((e, i) => ({
      where: `recommendedEvents[${i}].reason`,
      text: e.reason,
    })),
  ];
}

/** 4 つの確かめ。input は AI に渡したものと同じ。 */
export function checkOutput(
  output: AiOutput,
  input: Pick<PraiseInput, "evidences" | "eventCandidates">,
): CheckResult {
  const failed: CheckName[] = [];
  const details: string[] = [];

  // ① 引用した根拠 ID（とイベント ID）がすべて実在する。
  const evidenceIds = new Set(input.evidences.map((evidence: Evidence) => evidence.id));
  const eventIds = new Set(input.eventCandidates.map((event) => event.id));
  const missing = [
    ...output.praises.flatMap((p) => p.evidenceIds).filter((id) => !evidenceIds.has(id)),
    ...output.recommendedEvents.map((e) => e.eventId).filter((id) => !eventIds.has(id)),
  ];
  if (missing.length > 0) {
    failed.push("citedIdsExist");
    details.push(`実在しない ID: ${[...new Set(missing)].join(", ")}`);
  }

  // ② ほめる点が 1 つ以上（それぞれ根拠 ID が 1 つ以上）。
  if (output.praises.length < 1 || output.praises.some((p) => p.evidenceIds.length < 1)) {
    failed.push("hasPraise");
    details.push("ほめる点が無い、または根拠 ID の無いほめる点がある");
  }

  // ③ 次にやることが 1〜3 個。
  if (output.nextActions.length < 1 || output.nextActions.length > 3) {
    failed.push("nextActionsCount");
    details.push(`次にやることが ${output.nextActions.length} 個（1〜3 個のはず）`);
  }

  // ④ 出力が日本語だけ。
  const nouns = collectProperNouns(input);
  const notJapanese = collectTexts(output).filter(({ text }) => !isJapaneseText(text, nouns));
  if (notJapanese.length > 0) {
    failed.push("japaneseOnly");
    details.push(`日本語でない文: ${notJapanese.map((item) => item.where).join(", ")}`);
  }

  return { ok: failed.length === 0, failed, details };
}
