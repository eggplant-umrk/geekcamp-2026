import type { Diagnosis, Notebook } from "@next-commit/shared";
import { DiagnosisSchema, NotebookSchema } from "@next-commit/shared";
import { endpoints } from "./endpoints";

// 取りに行く処理は、このファイルにまとめる。
// 本物の api/ につなぎ替えるときは、ここ（と endpoints.ts）だけを直す。

/** API の置き場所。空のときは、画面と同じ場所（開発中は MSW が見本を返す）。 */
const baseUrl: string = import.meta.env.VITE_API_BASE_URL ?? "";

/** 取ってきたものを、shared の Zod で確かめてから返す。 */
async function getJson<T>(path: string, schema: { parse: (value: unknown) => T }): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`API がエラーを返した: ${response.status} ${path}`);
  }
  return schema.parse(await response.json());
}

/** いちばん新しい診断の結果を取る。 */
export function fetchLatestDiagnosis(): Promise<Diagnosis> {
  return getJson(endpoints.latestDiagnosis, DiagnosisSchema);
}

/** 話せるネタ帳を取る。 */
export function fetchNotebook(): Promise<Notebook> {
  return getJson(endpoints.notebook, NotebookSchema);
}
