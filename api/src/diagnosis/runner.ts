import { DiagnosisSchema } from "@next-commit/shared";
import type { PraiseWriter } from "../ai/praise";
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

export interface DiagnosisRunnerDeps {
  activity: ActivitySource;
  events: EventSource;
  praiseWriter: PraiseWriter;
  store: DiagnosisStore;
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
        throw new DiagnosisError(502, "ai_failed", `ほめ文を作れなかった: ${praise.reason}`);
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
      // 書き手が確かめを通さずに、ない根拠 ID などを返したときは、理由のある 502 にする。
      if (!parsed.success) {
        const summary = parsed.error.issues
          .slice(0, 3)
          .map((issue) => `${issue.path.join(".") || "(全体)"}: ${issue.message}`)
          .join(" / ");
        throw new DiagnosisError(
          502,
          "ai_invalid",
          `AI の出力が診断の決まりに合わなかった（根拠 ID の実在など）: ${summary}`,
        );
      }
      return parsed.data;
    },
  };
}
