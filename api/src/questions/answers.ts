import type { Answer, AnswerEvidence, Question } from "@next-commit/shared";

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

/** 答えを answer の根拠にする。checkAnswers を通った答えだけを渡す。 */
export function answersToEvidences(
  answers: readonly Answer[],
  questions: readonly Question[],
  answeredAt: string,
): AnswerEvidence[] {
  return answers.map((answer) => {
    const question = questions.find((q) => q.id === answer.questionId);
    if (!question) throw new Error(`知らない問いの ID: ${answer.questionId}`);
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
