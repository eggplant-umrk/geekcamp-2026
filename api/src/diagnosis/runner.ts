import { DiagnosisSchema } from "@next-commit/shared";
import type { PraiseWriter, UsageLimiter } from "../ai/praise";
import { qiitaToEvidences, zennToEvidences } from "../articles/articles";
import { pickEventCandidates } from "../events/pick";
import { HOME_REGION_QUESTION_ID, toRegion } from "../events/region";
import { githubResponseToEvidences } from "../evidence/github";
import { computeDiff, computeLevel, countActivity } from "../level/level";
import { answersToEvidences } from "../questions/answers";
import { QUESTIONS } from "../questions/questions";
import type { DiagnosisRunner } from "../routes/diagnosis-runner";
import type { DiagnosisStore } from "../store";
import {
  AttemptInProgressError,
  type AttemptState,
  type DiagnosisAttemptStore,
  type ServedBy,
} from "./attempts";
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
  /**
   * 要求ごとの記録（diagnosis_attempts）。渡すと、requestId の付いた要求を 2 回数えない・AI を 2 回呼ばない。
   * 記録が読めない（表がまだ無いなど）ときは、記録なしで今までどおり進む（ログに attempts_unavailable）。
   */
  attempts?: DiagnosisAttemptStore;
  /** 要求を受けた口。記録に残す。省略すると local。 */
  servedBy?: ServedBy;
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
  const servedBy = deps.servedBy ?? "local";
  return {
    async run({ userId, request, requestId, report }) {
      // 送り直しの記録を読む。記録が読めないときは、記録なしで今までどおり進む。
      let attempts = requestId && deps.attempts ? deps.attempts : null;
      let state: AttemptState = { kind: "new" };
      if (attempts && requestId) {
        try {
          state = await attempts.begin(userId, requestId, servedBy);
        } catch (error) {
          if (error instanceof AttemptInProgressError) {
            throw new DiagnosisError("diagnosis_in_progress");
          }
          report?.("attempts_unavailable");
          attempts = null;
        }
      }
      // 前の要求で診断まで作れていたら、その診断を返す（数えない・AI を呼ばない）。
      if (state.kind === "done") {
        const found = await deps.store.getById(userId, state.diagnosisId);
        if (found) {
          report?.("attempt_replayed");
          return found;
        }
        // 記録はあるのに診断が無いことは、ふつう起きない（保存してから記録する）。数えずに 409 にする。
        throw new DiagnosisError("diagnosis_in_progress");
      }
      if (state.kind !== "new") report?.("attempt_replayed");

      // 1 時間あたりの要求の上限。GitHub を呼ぶ前に数える（ここまででログイン・入力は確かめ済み）。
      // 送り直し（同じ requestId）は、前の要求で数え済みなので数えない。
      if (state.kind === "new") {
        if (deps.requestLimiter && !(await deps.requestLimiter.tryConsume(userId))) {
          throw new DiagnosisError("rate_limited_hourly");
        }
        // 数えたことを残す（429 で止まった要求は残さないので、同じ requestId でも次はまた数える）。
        if (attempts && requestId) {
          try {
            await attempts.markCounted(userId, requestId);
          } catch {
            report?.("attempts_unavailable");
            attempts = null;
          }
        }
      }
      // 回数が尽きた利用者は、GitHub も DB の重い読みも使う前に 429 にする。
      // AI の出力が残っている送り直しは、AI を呼ばないので見ない。
      if (state.kind !== "ai_done" && deps.limiter && !(await deps.limiter.hasRemaining(userId))) {
        throw new DiagnosisError("rate_limited");
      }
      const responses = await deps.activity.fetchActivity(request.githubLogin);
      const activityEvidences = [
        ...githubResponseToEvidences(responses.github),
        ...zennToEvidences(responses.zenn),
        ...qiitaToEvidences(responses.qiita),
      ];
      // 質問の答えも根拠にする（ID は問いの ID から決まる）。レベルには数えない。
      const createdAt = deps.now();
      const answerEvidences = answersToEvidences(request.answers ?? [], QUESTIONS, createdAt);
      // ほめる点は 1 個以上の決まりなので、活動の根拠も答えも無いときは作らずに 422 を返す。
      // 公開リポジトリが 0 個の人も、答えが 1 つでもあれば、答えだけを根拠に診断する（Q43、2026/12/19）。
      if (activityEvidences.length === 0 && answerEvidences.length === 0) {
        throw new DiagnosisError("no_evidence");
      }
      const evidences = [...activityEvidences, ...answerEvidences];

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

      // 住んでいる地方（答えない・答えなしは null）。近いイベントと交通費が出るイベントを上に出すのに使う。
      const homeRegion = toRegion(
        (request.answers ?? []).find((answer) => answer.questionId === HOME_REGION_QUESTION_ID)
          ?.answerText,
      );
      const eventCandidates = pickEventCandidates(await deps.events.listEvents(), {
        level: level.level,
        interests: request.interests,
        now: createdAt,
        homeRegion,
      });

      // AI の出力が残っている送り直しは、AI を呼ばずにその出力を使う。
      // それ以外は、AI を呼ぶ前に目印を付ける。ほかの要求が先に付けていたら、呼ばずに 409。
      if (state.kind !== "ai_done" && attempts && requestId) {
        let claimed = true;
        try {
          claimed = await attempts.claimAi(userId, requestId);
        } catch {
          report?.("attempts_unavailable");
          attempts = null;
        }
        if (!claimed) throw new DiagnosisError("diagnosis_in_progress");
      }
      const praise =
        state.kind === "ai_done"
          ? { ok: true as const, output: state.output, attempts: 0, notices: [] }
          : await deps.praiseWriter.writePraise({
              userId,
              evidences,
              level,
              diff,
              eventCandidates,
              homeRegion,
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
      // 診断を保存する前に落ちても、送り直しで AI を呼ばずに済むように、出力を残す。
      if (state.kind !== "ai_done" && attempts && requestId) {
        try {
          await attempts.saveAiOutput(userId, requestId, praise.output);
        } catch {
          report?.("attempts_unavailable");
        }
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
      // Zod の path など内部の形は返さず、ログにも出さない（理由の種類だけ）。
      if (!parsed.success) {
        throw new DiagnosisError("ai_invalid", "claude_invalid_output");
      }
      return parsed.data;
    },
    async complete({ userId, requestId, diagnosisId, report }) {
      if (!requestId || !deps.attempts) return;
      try {
        await deps.attempts.finish(userId, requestId, diagnosisId, servedBy);
      } catch {
        report?.("attempts_unavailable");
      }
    },
  };
}
