import type { AiOutput, Event, Evidence } from "@next-commit/shared";

/** AI が書く部分（model を除いた出力）。 */
type AiPraiseBody = Omit<AiOutput, "model">;

// AI の文の中身を、コードで見る（形と ID の確かめは praise.ts の validatePraiseOutput）。
// ここで見つけたものは弾かない（作り直しに回さない）。ログに 1 行残すだけ（2026/12/16、梅澤）。
// 防ぐのは prompt の決まりの役目。ここは、決まりが守られているかを数えるためのもの。

/**
 * ほめる文の中の、レベルの数や上がり下がりの説明（例：「レベルは 3 です」「Lv3」「Level 3」「レベルが一つ上がった」）。
 * レベルは画面が別に出すので、ほめる文には書かない決まり（prompt）。当たったらログに残す。
 * 「レベルの高さ」「レベルアップにつながる」や、「レベルは3年分」のように数字のあとに単位が続く言い方は弾かない。
 */
const LEVEL_MENTIONS = [
  /(レベル|Lv\.?|Level)\s*[はがも]?\s*[0-9０-９]+(?![0-9０-９])(?!\s*(年|回|個|件|日|か月|ヶ月|つ|本|人|時間|週|分|%|％))/i,
  /レベル\s*[がは].{0,4}?(上が|下が|上昇|変わ)/,
];

/**
 * AI に渡した JSON の項目名・種類の名前。文にそのまま出たら、ログに残す。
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

/** ログに出す種類。failure-log.ts の決まった形（type は notice）。 */
export type TextNotice = "praise_level_mention" | "praise_json_key";

/** AI の文に見つけたものの種類を返す（重ならない）。無ければ空。文の中身は返さない。 */
export function findTextNotices(
  body: AiPraiseBody,
  input: { evidences: Evidence[]; eventCandidates: Event[] },
): TextNotice[] {
  const titles = [
    ...input.evidences.map((evidence) => evidence.title),
    ...input.eventCandidates.map((event) => event.title),
  ].sort((a, b) => b.length - a.length);

  const notices: TextNotice[] = [];
  const levelMentioned = body.praises.some((praise) => {
    const text = withoutTitles(praise.text, titles);
    return LEVEL_MENTIONS.some((pattern) => pattern.test(text));
  });
  if (levelMentioned) notices.push("praise_level_mention");

  const texts = [
    ...body.praises.map((praise) => praise.text),
    ...body.gaps.map((gap) => gap.text),
    ...body.nextActions.flatMap((action) => [action.title, action.detail]),
    ...body.recommendedEvents.map((recommended) => recommended.reason),
  ];
  // 全体に g が付いた正規表現は lastIndex を持つので、test ではなく matchAll の有無で見る。
  const hasJsonKey = texts.some(
    (text) => [...withoutTitles(text, titles).matchAll(JSON_KEY_PATTERN)].length > 0,
  );
  if (hasJsonKey) notices.push("praise_json_key");
  return notices;
}
