import type { CreateDiagnosisRequest, Diagnosis } from "@next-commit/shared";

/**
 * 診断を作る口。根拠・レベル・AI・イベントの処理は別の担当が作り、ここに差し込む。
 * 返す診断は DiagnosisSchema を通ること（呼ぶ側でも確かめる）。
 */
export interface DiagnosisRunner {
  run(input: {
    userId: string;
    request: CreateDiagnosisRequest;
    /** ログに 1 行残す口（failure-log.ts の決まった種類だけ）。診断は止めない。 */
    report?: (reason: string) => void;
  }): Promise<Diagnosis>;
}
