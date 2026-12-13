import type { AppType } from "@next-commit/api";
import type { Diagnosis, Notebook } from "@next-commit/shared";
import { DiagnosisSchema, NotebookSchema } from "@next-commit/shared";
import { hc } from "hono/client";
import { createDemoBackend, createDemoFetchers, parseDemoOptions } from "../demo/backend";
import { apiBaseUrl, apiMode, currentSearch } from "./mode";

// 取りに行く処理は、このファイルにまとめる。
// 型つきの呼び出し（hono/client）で道の名前を間違えないようにし、
// 返事は shared の Zod で確かめてから返す（型と実際の中身を両方守る）。
// 道の名前の一覧は endpoints.ts。api/ と同じことを endpoints.test.ts が確かめる。

/** fetch の差し替え口の型（テストで app.request に流すために使う）。 */
type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** 型つきの呼び出し口を作る。fetch と置き場所は省略できる（省略すると今の設定を使う）。 */
export function createApiClient(baseUrl: string = apiBaseUrl, fetchImpl?: FetchLike) {
  return hc<AppType>(baseUrl, fetchImpl ? { fetch: fetchImpl } : undefined);
}

const client = createApiClient();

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

/** 取得の関数を作る。api に向けたテストでは、fetch を差し替えた口を渡す。 */
export function createFetchers(api: ReturnType<typeof createApiClient>) {
  return {
    /** いちばん新しい診断の結果を取る。 */
    async fetchLatestDiagnosis(): Promise<Diagnosis> {
      const response = await api.api.diagnoses.latest.$get();
      return parseResponse(response, DiagnosisSchema, "diagnoses/latest");
    },
    /** 話せるネタ帳を取る。 */
    async fetchNotebook(): Promise<Notebook> {
      const response = await api.api.notebook.$get();
      return parseResponse(response, NotebookSchema, "notebook");
    },
  };
}

// queryFn に渡すので、引数なしの関数として出す（react-query が引数を渡しても影響しない）。
// demo のときは、外へ問い合わせず、見本（web/src/demo/）を返す。fetch も MSW も使わない。
const fetchers =
  apiMode === "demo"
    ? createDemoFetchers(createDemoBackend(parseDemoOptions(currentSearch())))
    : createFetchers(client);

/** いちばん新しい診断の結果を取る。 */
export const fetchLatestDiagnosis = (): Promise<Diagnosis> => fetchers.fetchLatestDiagnosis();

/** 話せるネタ帳を取る。 */
export const fetchNotebook = (): Promise<Notebook> => fetchers.fetchNotebook();
