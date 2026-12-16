import { z } from "zod";
import { HttpUrlSchema } from "./url";

// 根拠：取り込んだ活動から、コードが作る。AI はこの ID を引用してほめる。

/** 根拠の ID。コードが付ける（例：ev_github_repo_1）。 */
export const EvidenceIdSchema = z.string().regex(/^ev_[a-z0-9_]+$/, "根拠 ID は ev_ で始める");
export type EvidenceId = z.infer<typeof EvidenceIdSchema>;

/** 日時（ISO 8601、時差つき。例：2026-12-01T09:00:00+09:00）。 */
export const DateTimeSchema = z.iso.datetime({ offset: true });

const evidenceBase = {
  id: EvidenceIdSchema,
  /** 画面に出す短い題名（リポジトリ名・記事の題名・イベント名など）。 */
  title: z.string().min(1),
  /** その活動が起きた日時。 */
  occurredAt: DateTimeSchema,
};

/** GitHub のリポジトリ。数はコードが数える。 */
export const GithubRepoEvidenceSchema = z.strictObject({
  ...evidenceBase,
  kind: z.literal("github_repo"),
  /** owner/name の形。 */
  repoFullName: z.string().regex(/^[^/\s]+\/[^/\s]+$/),
  url: HttpUrlSchema,
  commitCount: z.int().min(0),
  languages: z.array(z.string().min(1)),
  hasReadme: z.boolean(),
});

/** Zenn・Qiita の記事。 */
export const ArticleEvidenceSchema = z.strictObject({
  ...evidenceBase,
  kind: z.literal("article"),
  site: z.enum(["zenn", "qiita"]),
  url: HttpUrlSchema,
  likeCount: z.int().min(0),
});

/** イベントへの参加。参加履歴は質問で聞くので、保存したイベントに無いこともある。 */
export const EventAttendanceEvidenceSchema = z.strictObject({
  ...evidenceBase,
  kind: z.literal("event_attendance"),
  /** 1日1回のバッチで保存したイベントに当たるものがあれば、その ID。無ければ null。 */
  eventId: z.string().min(1).nullable(),
  url: HttpUrlSchema.nullable(),
});

/** 質問への回答。 */
export const AnswerEvidenceSchema = z.strictObject({
  ...evidenceBase,
  kind: z.literal("answer"),
  questionId: z.string().min(1),
  questionText: z.string().min(1),
  answerText: z.string().min(1),
});

export type AnswerEvidence = z.infer<typeof AnswerEvidenceSchema>;

/**
 * 本人の申告（質問の答えから、コードが数にしたもの）。
 * 本番は Zenn・Qiita とイベント参加を取らないので、記事の本数・イベントの参加回数は質問で聞く。
 * 選んだ幅のいちばん小さい数を count にする（例：「1〜2 回」なら 1）。
 */
export const SelfReportEvidenceSchema = z.strictObject({
  ...evidenceBase,
  kind: z.literal("self_report"),
  metric: z.enum(["events_attended", "articles"]),
  /** 選んだ幅のいちばん小さい数。 */
  count: z.int().min(0),
  questionId: z.string().min(1),
  questionText: z.string().min(1),
  answerText: z.string().min(1),
});

export type SelfReportEvidence = z.infer<typeof SelfReportEvidenceSchema>;

export const EvidenceSchema = z.discriminatedUnion("kind", [
  GithubRepoEvidenceSchema,
  ArticleEvidenceSchema,
  EventAttendanceEvidenceSchema,
  AnswerEvidenceSchema,
  SelfReportEvidenceSchema,
]);
export type Evidence = z.infer<typeof EvidenceSchema>;
