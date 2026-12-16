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
import type { DiagnosisRequestLimiter } from "./hourly-limit";
import type { ActivitySource, EventSource } from "./sources";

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
  /**
   * 1 人 1 時間あたりの診断の要求の回数の上限。渡すと、GitHub を呼ぶ前に 1 回数え、
   * 超えていればすぐ 429 にする（422・502 になる要求も数える）。
   * 本番は必ず渡す（ProductionRunnerDeps）。見本・手元は渡さなくてよい。
   */
  requestLimiter?: DiagnosisRequestLimiter;
  /** 今の日時（ISO 8601）。テストでは決まったものを渡す。 */
  now: () => string;
  /** 診断の ID を作る。 */
  newId: () => string;
}

/** 本番の組み立てで使う型。2 つの上限の渡し忘れを、型で防ぐ。 */
export type ProductionRunnerDeps = DiagnosisRunnerDeps &
  Required<Pick<DiagnosisRunnerDeps, "limiter" | "requestLimiter">>;

/**
 * 診断の流れ。数える・比べる・絞るはコード、AI は書くだけ。
 * 根拠 → レベル → 前回との差分 → イベントの候補 → ほめ文 → 組み立て。
 */
export function createDiagnosisRunner(deps: DiagnosisRunnerDeps): DiagnosisRunner {
  return {
    async run({ userId, request, report }) {
      // 1 時間あたりの要求の上限。GitHub を呼ぶ前に数える（ここまででログイン・入力は確かめ済み）。
      if (deps.requestLimiter && !(await deps.requestLimiter.tryConsume(userId))) {
        throw new DiagnosisError("rate_limited_hourly");
      }
      // 回数が尽きた利用者は、GitHub も DB の重い読みも使う前に 429 にする。
      if (deps.limiter && !(await deps.limiter.hasRemaining(userId))) {
        throw new DiagnosisError("rate_limited");
      }
      const responses = await deps.activity.fetchActivity(request.githubLogin);
      const activityEvidences = [
        ...githubResponseToEvidences(responses.github),
        ...zennToEvidences(responses.zenn),
        ...qiitaToEvidences(responses.qiita),
      ];
      // ほめる点は 1 個以上の決まりなので、根拠が無いときは作らずに 422 を返す。
      if (activityEvidences.length === 0) {
        throw new DiagnosisError("no_evidence");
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
          throw new DiagnosisError("rate_limited");
        }
        // praise.reason（中の文）は返さず、ログにも出さない。理由の種類（failureReason）だけを渡す。
        throw new DiagnosisError("ai_failed", praise.failureReason);
      }
      // AI の文の決まり（ほめる点にレベルの話を書かない など）が守られていないときも、弾かずにログに残すだけ。
      for (const notice of praise.notices ?? []) report?.(notice);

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
      // Zod の path など内部の形は返さず、ログにも出さない（理由の種類だけ）。
      if (!parsed.success) {
        throw new DiagnosisError("ai_invalid", "claude_invalid_output");
      }
      return parsed.data;
    },
  };
}
