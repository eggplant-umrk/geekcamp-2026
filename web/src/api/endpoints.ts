// API の道（パス）の一覧。本物の api/ ができたら、ここを合わせる。
// 見本を返す MSW（src/mocks/handlers.ts）も、ここの値を使う。

export const endpoints = {
  /** いちばん新しい診断の結果。返す形は shared の DiagnosisSchema。 */
  latestDiagnosis: "/api/diagnoses/latest",
  /** 診断を作る（POST）。送る形は shared の CreateDiagnosisRequestSchema、返す形は DiagnosisSchema（201）。 */
  createDiagnosis: "/api/diagnoses",
  /** 話せるネタ帳（保存したほめ言葉の一覧）。返す形は shared の NotebookSchema。 */
  notebook: "/api/notebook",
  /** ほめた点をネタ帳に保存する（POST。道は notebook と同じ）。送る形は shared の SavePraiseRequestSchema、返す形は SavedPraiseSchema。 */
  saveNotebookPraise: "/api/notebook",
  /** AI の短い質問の一覧。返す形は shared の QuestionListSchema。 */
  questions: "/api/questions",
} as const;
