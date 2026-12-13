import { z } from "zod";

// AI の短い質問。問いはコードで固定し、AI には作らせない。答えは根拠（answer）になる。

/** 答えの文の長さの上限（文字数）。答えは AI に渡るので、長くなりすぎないようにする。 */
export const ANSWER_TEXT_MAX_LENGTH = 200;
/** 1 回の診断で送れる答えの数の上限。 */
export const ANSWERS_MAX_COUNT = 10;

const questionBase = {
  id: z.string().regex(/^q_[a-z0-9_]+$/, "問いの ID は q_ で始める"),
  /** 利用者に見せる問いの文。 */
  text: z.string().min(1),
};

/** 短い文で答える問い。 */
export const TextQuestionSchema = z.strictObject({
  ...questionBase,
  answerType: z.literal("text"),
});

/** 選択肢から選ぶ問い。 */
export const ChoiceQuestionSchema = z.strictObject({
  ...questionBase,
  answerType: z.literal("choice"),
  choices: z.array(z.string().min(1)).min(2),
});

export const QuestionSchema = z.discriminatedUnion("answerType", [
  TextQuestionSchema,
  ChoiceQuestionSchema,
]);
export type Question = z.infer<typeof QuestionSchema>;

/** GET /api/questions の返事。問いの一覧。 */
export const QuestionListSchema = z
  .strictObject({
    questions: z.array(QuestionSchema),
  })
  .superRefine((list, ctx) => {
    const seen = new Set<string>();
    list.questions.forEach((question, index) => {
      if (seen.has(question.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["questions", index, "id"],
          message: `問いの ID が重なっている: ${question.id}`,
        });
      }
      seen.add(question.id);
    });
  });
export type QuestionList = z.infer<typeof QuestionListSchema>;

/** 問い 1 つへの答え。 */
export const AnswerSchema = z.strictObject({
  questionId: questionBase.id,
  answerText: z.string().trim().min(1).max(ANSWER_TEXT_MAX_LENGTH),
});
export type Answer = z.infer<typeof AnswerSchema>;
