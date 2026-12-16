import type { AiOutput, Event, Evidence } from "@next-commit/shared";

/** AI が書く部分（model を除いた出力）。 */
type AiPraiseBody = Omit<AiOutput, "model">;

// AI の文の中身を、コードで確かめる（形と ID の確かめは praise.ts の validatePraiseOutput）。
// 見つけたものは「前回の間違い」として作り直しに回す。弾きすぎると作り直しが増えるので、
// はっきり間違いと言えるものだけを見る。

/**
 * ほめる文の中の、レベルの数や上がり下がりの説明（例：「レベルは 3 です」「Lv3」「Level 3」「レベルが一つ上がった」）。
 * レベルは画面が別に出すので、ほめる文には書かせない。
 * 「レベルの高さ」「レベルアップにつながる」や、「レベルは3年分」のように数字のあとに単位が続く言い方は弾かない。
 */
const LEVEL_MENTIONS = [
  /(レベル|Lv\.?|Level)\s*[はがも]?\s*[0-9０-９]+(?![0-9０-９])(?!\s*(年|回|個|件|日|か月|ヶ月|つ|本|人|時間|週|分|%|％))/i,
  /レベル\s*[がは].{0,4}?(上が|下が|上昇|変わ)/,
];

/**
 * AI に渡した JSON の項目名・種類の名前。文にそのまま出たら、日本語に言いかえさせる。
 * 本物の診断で「記事(articles)」と出た articles（level.counts の項目名）を含む。
 */
const JSON_KEYS = [
  "articles",
  "githubRepos",
  "githubCommits",
  "eventsAttended",
  "evidences",
  "eventCandidates",
  "commitCount",
  "hasReadme",
  "likeCount",
  "answerText",
  "questionText",
  "occurredAt",
  "countsDelta",
  "levelChange",
  "previousLevel",
  "newEvidenceIds",
  "github_repo",
  "event_attendance",
  "recommendedEvents",
  "nextActions",
];
const JSON_KEY_PATTERN = new RegExp(`(?<![A-Za-z_])(${JSON_KEYS.join("|")})(?![A-Za-z_])`, "g");

/** 入力の題名（根拠とイベント）を消した文。題名の中の語では弾かないため。長い題名から消す。 */
function withoutTitles(text: string, titles: string[]): string {
  return titles.reduce((rest, title) => rest.split(title).join(" "), text);
}

/** AI の文の問題を、作り直しの頼みに使える日本語で返す。無ければ空。 */
export function findTextProblems(
  body: AiPraiseBody,
  input: { evidences: Evidence[]; eventCandidates: Event[] },
): string[] {
  const titles = [
    ...input.evidences.map((evidence) => evidence.title),
    ...input.eventCandidates.map((event) => event.title),
  ].sort((a, b) => b.length - a.length);

  const problems: string[] = [];
  body.praises.forEach((praise, index) => {
    const text = withoutTitles(praise.text, titles);
    if (LEVEL_MENTIONS.some((pattern) => pattern.test(text))) {
      problems.push(
        `ほめる点 ${index + 1} にレベルの話が入っている。レベルは画面が別に出すので、ほめる点には書かない`,
      );
    }
  });

  const texts = [
    ...body.praises.map((praise) => praise.text),
    ...body.gaps.map((gap) => gap.text),
    ...body.nextActions.flatMap((action) => [action.title, action.detail]),
    ...body.recommendedEvents.map((recommended) => recommended.reason),
  ];
  const found = new Set<string>();
  for (const text of texts) {
    for (const match of withoutTitles(text, titles).matchAll(JSON_KEY_PATTERN)) {
      found.add(match[1] ?? "");
    }
  }
  for (const word of found) {
    problems.push(
      `英語の項目名「${word}」が入っている。日本語に言いかえる（JSON の項目名は書かない）`,
    );
  }
  return problems;
}
