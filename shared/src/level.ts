import { z } from "zod";
import { EvidenceIdSchema } from "./evidence";

// レベルと差分：どちらもコードが決める。AI は決めない。

/** レベル（1〜5）。段の数は仮。docs/questions-for-user.md の Q1。 */
export const LevelSchema = z.int().min(1).max(5);
export type Level = z.infer<typeof LevelSchema>;

/** レベルを決めるもとになる数。コードが根拠から数える。 */
export const ActivityCountsSchema = z.strictObject({
  githubRepos: z.int().min(0),
  githubCommits: z.int().min(0),
  articles: z.int().min(0),
  eventsAttended: z.int().min(0),
});
export type ActivityCounts = z.infer<typeof ActivityCountsSchema>;

export const LevelResultSchema = z.strictObject({
  level: LevelSchema,
  /** レベルを決めた規則の版。規則を変えたら上げる。 */
  ruleVersion: z.string().min(1),
  counts: ActivityCountsSchema,
});
export type LevelResult = z.infer<typeof LevelResultSchema>;

/** 数の増減（負の数もある）。 */
export const CountsDeltaSchema = z.strictObject({
  githubRepos: z.int(),
  githubCommits: z.int(),
  articles: z.int(),
  eventsAttended: z.int(),
});

/** 前回の診断との差分。 */
export const DiagnosisDiffSchema = z.strictObject({
  previousDiagnosisId: z.string().min(1),
  previousLevel: LevelSchema,
  /** 今回のレベル − 前回のレベル。 */
  levelChange: z.int().min(-4).max(4),
  countsDelta: CountsDeltaSchema,
  /** 前回には無かった根拠の ID。 */
  newEvidenceIds: z.array(EvidenceIdSchema),
});
export type DiagnosisDiff = z.infer<typeof DiagnosisDiffSchema>;
