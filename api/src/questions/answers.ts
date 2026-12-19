import type { Answer, AnswerEvidence, Question, SelfReportEvidence } from "@next-commit/shared";
import { HOME_REGION_QUESTION_ID } from "../events/region";

/** 答えの根拠 ID。問いの ID から決まるので、毎回同じになる。 */
export function answerEvidenceId(questionId: string): string {
  return `ev_answer_${questionId.replace(/^q_/, "")}`;
}

/** 答えの確かめ。問題があれば、人が読む文の一覧を返す（無ければ空）。 */
export function checkAnswers(answers: readonly Answer[], questions: readonly Question[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const answer of answers) {
    const question = questions.find((q) => q.id === answer.questionId);
    if (!question) {
      problems.push(`知らない問いの ID: ${answer.questionId}`);
      continue;
    }
    if (seen.has(answer.questionId))
      problems.push(`同じ問いに 2 回答えている: ${answer.questionId}`);
    seen.add(answer.questionId);
    if (question.answerType === "choice" && !question.choices.includes(answer.answerText)) {
      problems.push(`選択肢に無い答え: ${answer.questionId}`);
    }
  }
  return problems;
}

/**
 * 本人の申告として数える問い。選んだ幅のいちばん小さい数を数にする（AI にはさせない）。
 * 同じ問いの答えは、answer の根拠にはせず、self_report の根拠だけにする（二重に出さないため）。
 */
export const SELF_REPORT_QUESTIONS: Readonly<
  Record<string, { metric: SelfReportEvidence["metric"]; counts: Readonly<Record<string, number>> }>
> = {
  q_events_count: {
    metric: "events_attended",
    counts: { "0 回": 0, "1〜2 回": 1, "3〜5 回": 3, "6 回以上": 6 },
  },
  q_articles_count: {
    metric: "articles",
    counts: { "0 本": 0, "1〜2 本": 1, "3〜5 本": 3, "6 本以上": 6 },
  },
};

/** 本人の申告の根拠 ID。answer の根拠（ev_answer_…）とぶつからない。 */
export function selfReportEvidenceId(metric: SelfReportEvidence["metric"]): string {
  return `ev_self_${metric}`;
}

/** 根拠にしない問い。住んでいる地方は、イベントの並べ方にだけ使う（ほめる材料にしない。答えだけで診断が通らないように）。 */
export const NOT_EVIDENCE_QUESTION_IDS: readonly string[] = [HOME_REGION_QUESTION_ID];

/** 答えを根拠にする。checkAnswers を通った答えだけを渡す。申告の問いは self_report、ほかは answer。地方の答えは除く。 */
export function answersToEvidences(
  answers: readonly Answer[],
  questions: readonly Question[],
  answeredAt: string,
): (AnswerEvidence | SelfReportEvidence)[] {
  return answers
    .filter((answer) => !NOT_EVIDENCE_QUESTION_IDS.includes(answer.questionId))
    .map((answer) => {
      const question = questions.find((q) => q.id === answer.questionId);
      if (!question) throw new Error(`知らない問いの ID: ${answer.questionId}`);
      const selfReport = SELF_REPORT_QUESTIONS[question.id];
      const count = selfReport?.counts[answer.answerText];
      if (selfReport && count !== undefined) {
        return {
          id: selfReportEvidenceId(selfReport.metric),
          kind: "self_report" as const,
          title: question.text,
          occurredAt: answeredAt,
          metric: selfReport.metric,
          count,
          questionId: question.id,
          questionText: question.text,
          answerText: answer.answerText,
        };
      }
      return {
        id: answerEvidenceId(answer.questionId),
        kind: "answer" as const,
        title: question.text,
        occurredAt: answeredAt,
        questionId: question.id,
        questionText: question.text,
        answerText: answer.answerText,
      };
    });
}
