import type { CreateDiagnosisRequest, Diagnosis } from "@next-commit/shared";

/**
 * 診断を作る口。根拠・レベル・AI・イベントの処理は別の担当が作り、ここに差し込む。
 * 返す診断は DiagnosisSchema を通ること（呼ぶ側でも確かめる）。
 */
export interface DiagnosisRunner {
  run(input: {
    userId: string;
    request: CreateDiagnosisRequest;
    /**
     * 画面が付けた要求の ID（送り直しても同じ）。あれば、同じ要求を 2 回数えない・AI を 2 回呼ばない。
     * 無い（古い画面）ときは、今までどおり毎回数える。
     */
    requestId?: string;
    /** ログに 1 行残す口（failure-log.ts の決まった種類だけ）。診断は止めない。 */
    report?: (reason: string) => void;
  }): Promise<Diagnosis>;
  /**
   * 診断を保存したあとに呼ぶ（app.ts）。要求の記録に、作れた診断の ID を残す。
   * 失敗しても診断は返す（記録が残らないだけ）。
   */
  complete?(input: {
    userId: string;
    requestId?: string;
    diagnosisId: string;
    report?: (reason: string) => void;
  }): Promise<void>;
}
