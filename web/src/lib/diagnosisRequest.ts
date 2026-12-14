import {
  type CreateDiagnosisRequest,
  CreateDiagnosisRequestSchema,
  INTEREST_MAX_LENGTH,
  type Question,
} from "@next-commit/shared";

/** 興味に入れない答え。 */
const NOT_INTERESTS = ["まだ決めていない", "まだ分からない"];
/** これらの問いで選んだ語を、興味にも入れる（気になる分野と、出てみたい場）。 */
export const INTEREST_QUESTION_IDS = ["q_interest_area", "q_event_style"];
export const INTERESTS_MAX_COUNT = 5;

export interface QuestionForm {
  githubLogin: string;
  /** 追加で書いた興味（「、」か「,」で区切る）。 */
  extraInterests: string;
  /** 問いの ID → 答え。 */
  answers: Record<string, string>;
}

export type BuildResult =
  | { ok: true; request: CreateDiagnosisRequest }
  | { ok: false; message: string };

/** 画面の入力を、POST /api/diagnoses の形（shared）にする。直してほしい所があれば、その文を返す。 */
export function buildDiagnosisRequest(form: QuestionForm, questions: Question[]): BuildResult {
  const chosen = INTEREST_QUESTION_IDS.map((id) => form.answers[id] ?? "");
  const extra = form.extraInterests.split(/[、,，\n]/);
  const interests = [
    ...new Set(
      [...chosen, ...extra]
        .map((word) => word.trim())
        .filter((word) => word !== "" && !NOT_INTERESTS.includes(word)),
    ),
  ];
  if (interests.length > INTERESTS_MAX_COUNT) {
    return { ok: false, message: `興味は ${INTERESTS_MAX_COUNT} 個までにしてください。` };
  }
  if (interests.some((word) => word.length > INTEREST_MAX_LENGTH)) {
    return { ok: false, message: `興味は 1 つ ${INTEREST_MAX_LENGTH} 文字までにしてください。` };
  }

  // 飛ばした問い（空の答え）は送らない。
  const answers = questions.flatMap((question) => {
    const answerText = form.answers[question.id]?.trim() ?? "";
    return answerText === "" ? [] : [{ questionId: question.id, answerText }];
  });

  const parsed = CreateDiagnosisRequestSchema.safeParse({
    githubLogin: form.githubLogin.trim(),
    interests,
    answers,
  });
  if (parsed.success) return { ok: true, request: parsed.data };
  const badLogin = parsed.error.issues.some((issue) => issue.path[0] === "githubLogin");
  return {
    ok: false,
    message: badLogin
      ? "GitHub の名前を確かめてください（英数字とハイフン、39 文字まで）。"
      : "入力を確かめてください。",
  };
}
