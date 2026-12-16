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
/** 「ほかに興味のあること」の欄の最大の長さ。興味 5 個（1 つ 50 文字）を「、」で区切った長さ。 */
export const EXTRA_INTERESTS_MAX_LENGTH = INTERESTS_MAX_COUNT * (INTEREST_MAX_LENGTH + 1) - 1;

export interface QuestionForm {
  githubLogin: string;
  /** 追加で書いた興味（「、」か「,」で区切る）。 */
  extraInterests: string;
  /** 問いの ID → 答え。 */
  answers: Record<string, string>;
}

export type BuildResult =
  | { ok: true; request: CreateDiagnosisRequest }
  | { ok: false; message: string; missing: string[] };

/** GitHub の名前の欄を指す印（ほかの欄は、問いの ID で指す）。 */
export const GITHUB_LOGIN_FIELD = "githubLogin";

/**
 * 必須なのに空の欄を、画面の上から順に返す。
 * 必須は、GitHub の名前と、選ぶ形（choice）の問いすべて。文の問いと追加の興味は任意。
 */
export function findMissing(form: QuestionForm, questions: Question[]): string[] {
  const name = form.githubLogin.trim() === "" ? [GITHUB_LOGIN_FIELD] : [];
  const choices = questions
    .filter((question) => question.answerType === "choice")
    .filter((question) => (form.answers[question.id]?.trim() ?? "") === "")
    .map((question) => question.id);
  return [...name, ...choices];
}

/** 画面の入力を、POST /api/diagnoses の形（shared）にする。直してほしい所があれば、その文を返す。 */
export function buildDiagnosisRequest(form: QuestionForm, questions: Question[]): BuildResult {
  const missing = findMissing(form, questions);
  if (missing.length > 0) {
    return { ok: false, message: "まだ入れていない必須の項目があります。", missing };
  }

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
    const message = `興味は ${INTERESTS_MAX_COUNT} 個までにしてください。`;
    return { ok: false, message, missing };
  }
  if (interests.some((word) => word.length > INTEREST_MAX_LENGTH)) {
    const message = `興味は 1 つ ${INTEREST_MAX_LENGTH} 文字までにしてください。`;
    return { ok: false, message, missing };
  }

  // 飛ばした文の問い（空の答え）は送らない。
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
    missing,
  };
}
