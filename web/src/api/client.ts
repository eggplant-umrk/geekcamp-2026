import type { AppType } from "@next-commit/api";
import type { Diagnosis, Notebook } from "@next-commit/shared";
import { DiagnosisSchema, NotebookSchema } from "@next-commit/shared";
import { hc } from "hono/client";
import { apiBaseUrl } from "./mode";

// 取りに行く処理は、このファイルにまとめる。
// 型つきの呼び出し（hono/client）で道の名前を間違えないようにし、
// 返事は shared の Zod で確かめてから返す（型と実際の中身を両方守る）。
// 道の名前の一覧は endpoints.ts。api/ と同じことを endpoints.test.ts が確かめる。

const client = hc<AppType>(apiBaseUrl);

/** 返事を確かめて返す。エラーの返事のときは投げる。 */
async function parseResponse<T>(
  response: Response,
  schema: { parse: (value: unknown) => T },
  label: string,
): Promise<T> {
  if (!response.ok) {
    throw new Error(`API がエラーを返した: ${response.status} ${label}`);
  }
  return schema.parse(await response.json());
}

/** いちばん新しい診断の結果を取る。 */
export async function fetchLatestDiagnosis(): Promise<Diagnosis> {
  const response = await client.api.diagnoses.latest.$get();
  return parseResponse(response, DiagnosisSchema, "diagnoses/latest");
}

/** 話せるネタ帳を取る。 */
export async function fetchNotebook(): Promise<Notebook> {
  const response = await client.api.notebook.$get();
  return parseResponse(response, NotebookSchema, "notebook");
}
