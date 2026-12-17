import type { AiOutput, Event, Evidence } from "@next-commit/shared";

/** AI が書く部分（model を除いた出力）。 */
type AiPraiseBody = Omit<AiOutput, "model">;

// AI の文の中身を、コードで見る（形と ID の確かめは praise.ts の validatePraiseOutput）。
// 言い方の決まり違い（findTextNotices）は弾かない（作り直しに回さない）。ログに 1 行残すだけ（2026/12/16、梅澤）。
// 守りのための確かめ（findTextProblems：URL・空白だけの文・同じイベントの重なり）は弾く。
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
  "self_report",
  "events_attended",
  "recommendedEvents",
  "nextActions",
];
const JSON_KEY_PATTERN = new RegExp(`(?<![A-Za-z_])(${JSON_KEYS.join("|")})(?![A-Za-z_])`, "g");

/** 入力の題名（根拠とイベント）を消した文。題名の中の語では弾かないため。長い題名から消す。 */
function withoutTitles(text: string, titles: string[]): string {
  return titles.reduce((rest, title) => rest.split(title).join(" "), text);
}

/** AI が書いた文を全部（ほめる点・足りないところ・次にやること・イベントの理由）。 */
function allTexts(body: AiPraiseBody): string[] {
  return [
    ...body.praises.map((praise) => praise.text),
    ...body.gaps.map((gap) => gap.text),
    ...body.nextActions.flatMap((action) => [action.title, action.detail]),
    ...body.recommendedEvents.map((recommended) => recommended.reason),
  ];
}

/** URL の形（http://・https://・www.）。題名の中にあっても弾く（URL を画面に出さない）。 */
const URL_PATTERN = /https?:\/\/|(?<![A-Za-z0-9_-])www\./i;

/**
 * 弾くもの（作り直しに回す）。言い方の決まり違い（下の notices）とは違い、守りのための確かめ。
 * - URL を含む文（外から来た文の指示で、知らないサイトへ誘う文を出さない）
 * - 空白だけの文
 * - 同じイベントを 2 回以上おすすめする
 * 返すのは問題の種類の文だけ（AI の文の中身は入れない）。
 */
export function findTextProblems(body: AiPraiseBody): string[] {
  const texts = allTexts(body);
  const problems: string[] = [];
  if (texts.some((text) => URL_PATTERN.test(text))) problems.push("文に URL が入っている");
  if (texts.some((text) => text.trim() === "")) problems.push("空白だけの文がある");
  const eventIds = body.recommendedEvents.map((recommended) => recommended.eventId);
  if (new Set(eventIds).size !== eventIds.length) problems.push("同じイベントを 2 回選んでいる");
  return problems;
}

/** ログに出す種類。failure-log.ts の決まった形（type は notice）。 */
export type TextNotice =
  | "praise_level_mention"
  | "praise_json_key"
  /** 1 回目の出力が上限で切れ、作り直しで通った（praise.ts が足す。文の確かめでは出ない）。 */
  | "praise_max_tokens_retried";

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

  const texts = allTexts(body);
  // 全体に g が付いた正規表現は lastIndex を持つので、test ではなく matchAll の有無で見る。
  const hasJsonKey = texts.some(
    (text) => [...withoutTitles(text, titles).matchAll(JSON_KEY_PATTERN)].length > 0,
  );
  if (hasJsonKey) notices.push("praise_json_key");
  return notices;
}
