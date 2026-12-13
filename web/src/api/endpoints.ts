// API の道（パス）の一覧。本物の api/ ができたら、ここを合わせる。
// 見本を返す MSW（src/mocks/handlers.ts）も、ここの値を使う。

export const endpoints = {
  /** いちばん新しい診断の結果。返す形は shared の DiagnosisSchema。 */
  latestDiagnosis: "/api/diagnoses/latest",
  /** 話せるネタ帳（保存したほめ言葉の一覧）。返す形は shared の NotebookSchema。 */
  notebook: "/api/notebook",
  /** AI の短い質問の一覧。返す形は shared の QuestionListSchema。 */
  questions: "/api/questions",
} as const;
