// 梅澤が決めた規則（2026/12/12）。

import type {
  ActivityCounts,
  DiagnosisDiff,
  Evidence,
  Level,
  LevelResult,
} from "@next-commit/shared";
import { DiagnosisDiffSchema, LevelResultSchema } from "@next-commit/shared";

/**
 * 規則の版。規則か、数え方（レベルに使う数の取り方）を変えたら上げる。
 * 版が違う前回とは、差分を出さない（computeDiff）。数え方が違う数を引き算すると、意味の無い差になるため。
 * - 2026-12-12-v2：梅澤が決めた規則（Q10）
 * - 2026-12-16-v3：commit を、本人のリポジトリの作者を問わない全部の数にした（Q28、PR #67）。fork を問い合わせで除いた（PR #70）。規則の表は v2 と同じ
 * - 2026-12-17-v4：記事の本数・イベントの参加回数を、質問の答え（self_report）からも数えるようにした。本物の記事・イベントの数と答えの数は、大きい方を使う。規則の表は v3 と同じ
 */
export const LEVEL_RULE_VERSION = "2026-12-17-v4";

/** 1 以上の数がある種類（リポジトリ・記事・イベント）がいくつあるか。 */
function activeKinds(counts: ActivityCounts): number {
  return [counts.githubRepos, counts.articles, counts.eventsAttended].filter((n) => n >= 1).length;
}

/** レベルの規則の表。上から順に見て、最初に当てはまったものを使う。 */
export const LEVEL_RULES: ReadonlyArray<{
  level: Level;
  matches: (counts: ActivityCounts) => boolean;
}> = [
  {
    level: 5,
    matches: (c) =>
      c.githubRepos >= 8 && c.githubCommits >= 300 && c.articles >= 3 && c.eventsAttended >= 3,
  },
  {
    level: 4,
    matches: (c) =>
      c.githubRepos >= 4 && c.githubCommits >= 100 && (c.articles >= 1 || c.eventsAttended >= 1),
  },
  {
    level: 3,
    matches: (c) => (c.githubRepos >= 2 && c.githubCommits >= 20) || activeKinds(c) >= 2,
  },
  {
    level: 2,
    matches: (c) =>
      (c.githubRepos >= 1 && c.githubCommits >= 5) || c.articles >= 1 || c.eventsAttended >= 1,
  },
];

/** 根拠から、レベルのもとになる数を数える。 */
export function countActivity(evidences: Evidence[]): ActivityCounts {
  const counts: ActivityCounts = {
    githubRepos: 0,
    githubCommits: 0,
    articles: 0,
    eventsAttended: 0,
  };
  // 本人の申告は、本物の記事・イベントの数と二重にしない（大きい方を使う）。答えが無ければ 0。
  let reportedArticles = 0;
  let reportedEvents = 0;
  for (const evidence of evidences) {
    if (evidence.kind === "self_report") {
      if (evidence.metric === "articles")
        reportedArticles = Math.max(reportedArticles, evidence.count);
      else reportedEvents = Math.max(reportedEvents, evidence.count);
    } else if (evidence.kind === "github_repo") {
      counts.githubRepos += 1;
      counts.githubCommits += evidence.commitCount;
    } else if (evidence.kind === "article") {
      counts.articles += 1;
    } else if (evidence.kind === "event_attendance") {
      counts.eventsAttended += 1;
    }
  }
  counts.articles = Math.max(counts.articles, reportedArticles);
  counts.eventsAttended = Math.max(counts.eventsAttended, reportedEvents);
  return counts;
}

/** 数からレベルを決める。 */
export function computeLevel(counts: ActivityCounts): LevelResult {
  const level = LEVEL_RULES.find((rule) => rule.matches(counts))?.level ?? 1;
  return LevelResultSchema.parse({ level, ruleVersion: LEVEL_RULE_VERSION, counts });
}

/** 前回との差分。前回が無い・前回と規則の版が違うときは null（初めての診断と同じ扱い）。 */
export function computeDiff(
  current: { level: LevelResult; evidences: Evidence[] },
  previous: { diagnosisId: string; level: LevelResult; evidenceIds: string[] } | null,
): DiagnosisDiff | null {
  if (previous === null) return null;
  if (previous.level.ruleVersion !== current.level.ruleVersion) return null;
  const now = current.level.counts;
  const before = previous.level.counts;
  const previousIds = new Set(previous.evidenceIds);
  return DiagnosisDiffSchema.parse({
    previousDiagnosisId: previous.diagnosisId,
    previousLevel: previous.level.level,
    levelChange: current.level.level - previous.level.level,
    countsDelta: {
      githubRepos: now.githubRepos - before.githubRepos,
      githubCommits: now.githubCommits - before.githubCommits,
      articles: now.articles - before.articles,
      eventsAttended: now.eventsAttended - before.eventsAttended,
    },
    newEvidenceIds: current.evidences.map((e) => e.id).filter((id) => !previousIds.has(id)),
  });
}
