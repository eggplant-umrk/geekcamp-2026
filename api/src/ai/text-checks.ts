import type { AiOutput, Event, Evidence } from "@next-commit/shared";

/** AI が書く部分（model を除いた出力）。 */
type AiPraiseBody = Omit<AiOutput, "model">;

// AI の文の中身を、コードで確かめる（形と ID の確かめは praise.ts の validatePraiseOutput）。
// 見つけたものは「前回の間違い」として作り直しに回す。

/** ほめる文の中の、レベルの数や説明。レベルは画面が別に出すので、ほめる文には書かせない。 */
const LEVEL_MENTION = /レベル|Lv\.?\s*[0-9０-９]/i;

/** AI に渡した JSON の項目名・種類の名前。文にそのまま出たら、日本語に言いかえさせる。 */
const JSON_KEYS = [
  "evidences",
  "eventCandidates",
  "commitCount",
  "hasReadme",
  "likeCount",
  "answerText",
  "questionText",
  "occurredAt",
  "githubRepos",
  "githubCommits",
  "eventsAttended",
  "countsDelta",
  "levelChange",
  "previousLevel",
  "newEvidenceIds",
  "github_repo",
  "event_attendance",
  "recommendedEvents",
  "nextActions",
];
const JSON_KEY_PATTERN = new RegExp(`(?<![A-Za-z_])(${JSON_KEYS.join("|")})(?![A-Za-z_])`);

/** 日本語のすぐ後ろのかっこの中の、小文字で始まる英語（例：「記事(articles)」）。 */
const PARENTHESIZED_ENGLISH = /[぀-ゟ゠-ヿ一-鿿々ー]\s*[（(]\s*([a-z][a-z_ ]*[a-z])\s*[）)]/gu;

/** 文の中に出てよい英字の名前（入力にある題名・言語・タグ）。小文字にしてくらべる。 */
function knownNames(evidences: Evidence[], eventCandidates: Event[]): Set<string> {
  const names = new Set<string>();
  for (const evidence of evidences) {
    names.add(evidence.title.toLowerCase());
    if (evidence.kind === "github_repo") {
      for (const language of evidence.languages) names.add(language.toLowerCase());
    }
  }
  for (const event of eventCandidates) {
    names.add(event.title.toLowerCase());
    for (const tag of event.tags) names.add(tag.toLowerCase());
  }
  return names;
}

/** AI の文の問題を、作り直しの頼みに使える日本語で返す。無ければ空。 */
export function findTextProblems(
  body: AiPraiseBody,
  input: { evidences: Evidence[]; eventCandidates: Event[] },
): string[] {
  const problems: string[] = [];
  body.praises.forEach((praise, index) => {
    if (LEVEL_MENTION.test(praise.text)) {
      problems.push(
        `ほめる点 ${index + 1} にレベルの話が入っている。レベルは画面が別に出すので、ほめる点には書かない`,
      );
    }
  });

  const names = knownNames(input.evidences, input.eventCandidates);
  const texts = [
    ...body.praises.map((praise) => praise.text),
    ...body.gaps.map((gap) => gap.text),
    ...body.nextActions.flatMap((action) => [action.title, action.detail]),
    ...body.recommendedEvents.map((recommended) => recommended.reason),
  ];
  const found = new Set<string>();
  for (const text of texts) {
    const key = text.match(JSON_KEY_PATTERN)?.[1];
    if (key) found.add(key);
    for (const match of text.matchAll(PARENTHESIZED_ENGLISH)) {
      const word = match[1] ?? "";
      // 根拠 ID（ev_）とイベント ID（evt_）は、英語の語ではない。
      if (/^evt?_/.test(word)) continue;
      if (!names.has(word.toLowerCase())) found.add(word);
    }
  }
  for (const word of found) {
    problems.push(`英語の語「${word}」が入っている。日本語に言いかえる（JSON の項目名は書かない）`);
  }
  return problems;
}
