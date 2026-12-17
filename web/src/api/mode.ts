// VITE_API_MODE・VITE_API_BASE_URL・VITE_API_FALLBACK_URL を読むのは、web/src/api/ のこのファイルだけ。

/** 取得先。mock = MSW の見本、api = 本物の api/、demo = 発表用の見本（外へ問い合わせない）。 */
export type ApiMode = "mock" | "api" | "demo";

/** 値から取得先を決める。api と demo 以外（未設定を含む）は mock にする。 */
export function parseApiMode(value: string | undefined): ApiMode {
  if (value === "api") return "api";
  if (value === "demo") return "demo";
  return "mock";
}

/**
 * build の取得先と URL の ?～ から、今の取得先を決める。
 * 本物（api）で build していても、URL に ?demo= があれば見本（demo）にする。
 * 発表は本番の画面の ?demo=freshman&step=… と ?demo=sophomore で行うので、本物に切り替えても見本が動くようにするため。
 * mock（手元の MSW）と demo の build は、今までどおり。
 */
export function resolveApiMode(buildMode: ApiMode, search: string): ApiMode {
  if (buildMode === "api" && new URLSearchParams(search).has("demo")) return "demo";
  return buildMode;
}

/** 今の取得先。?～ が変わるとページは読み込み直されるので、読み込んだときに 1 回だけ決める。 */
export const apiMode: ApiMode = resolveApiMode(
  parseApiMode(import.meta.env.VITE_API_MODE),
  currentSearch(),
);

/** API の置き場所。mock と demo のときは空（外へは問い合わせない）。 */
export const apiBaseUrl: string =
  apiMode === "api" ? (import.meta.env.VITE_API_BASE_URL ?? "") : "";

/**
 * 予備の診断の口（Supabase Edge Functions）の置き場所。api のときだけ。無い・空なら予備は使わない。
 * 診断を作る要求（POST /api/diagnoses）だけが使う。ほかの取得はいつも apiBaseUrl。
 */
export const apiFallbackUrl: string =
  apiMode === "api" ? (import.meta.env.VITE_API_FALLBACK_URL ?? "").trim() : "";

/** いまの URL の ?～ の部分。demo の見本の 2 人の切り替え（?demo=freshman など）に使う。 */
export function currentSearch(): string {
  return typeof window === "undefined" ? "" : window.location.search;
}
