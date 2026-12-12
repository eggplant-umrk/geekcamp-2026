// VITE_API_MODE と VITE_API_BASE_URL を読むのは、web/src/api/ のこのファイルだけ。

/** 取得先。mock = MSW の見本、api = 本物の api/。 */
export type ApiMode = "mock" | "api";

/** 値から取得先を決める。mock と api 以外（未設定を含む）は mock にする。 */
export function parseApiMode(value: string | undefined): ApiMode {
  return value === "api" ? "api" : "mock";
}

/** 今の取得先。 */
export const apiMode: ApiMode = parseApiMode(import.meta.env.VITE_API_MODE);

/** API の置き場所。mock のときは空（画面と同じ場所。MSW が見本を返す）。 */
export const apiBaseUrl: string =
  apiMode === "api" ? (import.meta.env.VITE_API_BASE_URL ?? "") : "";
