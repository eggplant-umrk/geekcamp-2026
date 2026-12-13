import { DiagnosisSchema } from "@next-commit/shared";
import type { PraiseWriter, UsageLimiter } from "../ai/praise";
import { qiitaToEvidences, zennToEvidences } from "../articles/articles";
import { pickEventCandidates } from "../events/pick";
import { githubResponseToEvidences } from "../evidence/github";
import { computeDiff, computeLevel, countActivity } from "../level/level";
import { answersToEvidences } from "../questions/answers";
import { QUESTIONS } from "../questions/questions";
import type { DiagnosisRunner } from "../routes/diagnosis-runner";
import type { DiagnosisStore } from "../store";
import { DiagnosisError } from "./errors";
import type { ActivitySource, EventSource } from "./sources";

/** 回数の上限に当たったときの文。画面にそのまま出せる。 */
export const RATE_LIMITED_MESSAGE = "今日の診断はここまでです。明日また試してください。";

/** AI の呼び出しに失敗したときの文。中の理由は入れない。 */
export const AI_FAILED_MESSAGE = "AI の呼び出しに失敗しました。少し待ってから試してください。";
/** AI の出力が決まりに合わなかったときの文。内部の形は入れない。 */
export const AI_INVALID_MESSAGE =
  "AI の答えを診断にできませんでした。少し待ってから試してください。";

export interface DiagnosisRunnerDeps {
  activity: ActivitySource;
  events: EventSource;
  praiseWriter: PraiseWriter;
  store: DiagnosisStore;
  /**
   * 回数の上限。渡すと、GitHub を呼ぶ前に残りがあるかを見て、無ければすぐ 429 にする。
   * 本番は必ず渡す。見本・手元は渡さなくてよい。
   */
  limiter?: UsageLimiter;
  /** 今の日時（ISO 8601）。テストでは決まったものを渡す。 */
  now: () => string;
  /** 診断の ID を作る。 */
  newId: () => string;
}

/**
 * 診断の流れ。数える・比べる・絞るはコード、AI は書くだけ。
 * 根拠 → レベル → 前回との差分 → イベントの候補 → ほめ文 → 組み立て。
 */
export function createDiagnosisRunner(deps: DiagnosisRunnerDeps): DiagnosisRunner {
  return {
    async run({ userId, request }) {
      // 回数が尽きた利用者は、GitHub も DB の重い読みも使う前に 429 にする。
      if (deps.limiter && !(await deps.limiter.hasRemaining(userId))) {
        throw new DiagnosisError(429, "rate_limited", RATE_LIMITED_MESSAGE);
      }
      const responses = await deps.activity.fetchActivity(request.githubLogin);
      const activityEvidences = [
        ...githubResponseToEvidences(responses.github),
        ...zennToEvidences(responses.zenn),
        ...qiitaToEvidences(responses.qiita),
      ];
      // ほめる点は 1 個以上の決まりなので、根拠が無いときは作らずに 422 を返す。
      if (activityEvidences.length === 0) {
        throw new DiagnosisError(
          422,
          "no_evidence",
          "活動の根拠が見つからないので、診断を作れない",
        );
      }

      // 質問の答えも根拠にする（ID は問いの ID から決まる）。レベルには数えない。
      const createdAt = deps.now();
      const evidences = [
        ...activityEvidences,
        ...answersToEvidences(request.answers ?? [], QUESTIONS, createdAt),
      ];

      const level = computeLevel(countActivity(evidences));
      const latest = await deps.store.getLatest(userId);
      const diff = computeDiff(
        { level, evidences },
        latest
          ? {
              diagnosisId: latest.id,
              level: latest.level,
              evidenceIds: latest.evidences.map((evidence) => evidence.id),
            }
          : null,
      );

      const eventCandidates = pickEventCandidates(await deps.events.listEvents(), {
        level: level.level,
        interests: request.interests,
        now: createdAt,
      });

      const praise = await deps.praiseWriter.writePraise({
        userId,
        evidences,
        level,
        diff,
        eventCandidates,
      });
      if (!praise.ok) {
        if (praise.limited) {
          throw new DiagnosisError(429, "rate_limited", RATE_LIMITED_MESSAGE);
        }
        // praise.reason（中の理由）は返さずに捨てる。利用者には決まった文だけ（ログは別の作業で足す）。
        throw new DiagnosisError(502, "ai_failed", AI_FAILED_MESSAGE);
      }

      const parsed = DiagnosisSchema.safeParse({
        schemaVersion: 1,
        id: deps.newId(),
        userId,
        createdAt,
        evidences,
        level,
        diff,
        eventCandidates,
        ai: praise.output,
      });
      // 書き手が確かめを通さずに、ない根拠 ID などを返したときは 502 にする。
      // Zod の path など内部の形は返さずに捨てる（ログは別の作業で足す）。
      if (!parsed.success) {
        throw new DiagnosisError(502, "ai_invalid", AI_INVALID_MESSAGE);
      }
      return parsed.data;
    },
  };
}
