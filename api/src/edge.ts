import { errorResponse } from "@next-commit/shared";
import { openDb } from "./db/client";
import { createProductionApp, type ProductionEnv, type ProductionOverrides } from "./production";

// 予備の診断の口（Supabase Edge Functions）の入口。ふだんは Cloudflare の Worker（worker.ts）が答え、
// 画面が Cloudflare に 2 回送っても落ちたときだけ、ここに送る（web/src/api/client.ts）。
// 作りは本番と同じ createProductionApp を使う（コードは 1 か所）。違うのは次の 3 つだけ。
// - 受けるのは POST /api/diagnoses（と、その CORS の下調べ）だけ。ほかの道は 404
// - Supabase の道（/<関数名>/api/diagnoses）を、api の道（/api/diagnoses）に直す
// - 答えた口を supabase として、ログと DB の記録（diagnosis_attempts.served_by）に残す
// 回数の上限・全員の上限・同じ要求を 2 回数えない記録は DB で数えるので、Cloudflare と同じものを使う。
// Deno の入口は supabase/functions/nobishiro-fallback/index.ts。この中では Deno を使わない（node でテストする）。

/** 予備の口で受ける道。 */
export const EDGE_PATH = "/api/diagnoses";

/** 環境変数の読み方（Deno.env.get など）。 */
export type EnvReader = (name: string) => string | undefined;

/**
 * Edge Functions の環境変数から、本番の env を作る。
 * SUPABASE_URL と SUPABASE_DB_URL は、Supabase が Edge Functions に自分で入れる。
 * DATABASE_URL を入れていれば、そちらを使う（Cloudflare と同じ接続プーラー）。
 */
export function edgeEnv(read: EnvReader): ProductionEnv {
  return {
    ANTHROPIC_API_KEY: read("ANTHROPIC_API_KEY"),
    GITHUB_TOKEN: read("GITHUB_TOKEN"),
    SUPABASE_URL: read("SUPABASE_URL"),
    DATABASE_URL: read("DATABASE_URL") || read("SUPABASE_DB_URL"),
    ALLOWED_ORIGIN: read("ALLOWED_ORIGIN"),
  };
}

/** 予備の口の 1 回の要求を処理する。DB の接続は、返事を作り終えたら閉じる。 */
export async function handleEdgeRequest(
  request: Request,
  env: ProductionEnv,
  overrides: Omit<ProductionOverrides, "servedBy"> = {},
): Promise<Response> {
  const url = new URL(request.url);
  // Supabase では、道の頭に関数の名前が付く（/nobishiro-fallback/api/diagnoses）。
  if (!url.pathname.endsWith(EDGE_PATH)) {
    return Response.json(errorResponse("not_found"), { status: 404 });
  }
  const apiRequest = new Request(new URL(`${EDGE_PATH}${url.search}`, url.origin), request);
  // 差し替えの DB（テスト）があれば、それを使う。DATABASE_URL が無ければ開かない（503 misconfigured）。
  const handle = !overrides.db && env.DATABASE_URL ? openDb(env) : null;
  try {
    return await createProductionApp(env, {
      ...overrides,
      ...(handle ? { db: handle.db } : {}),
      servedBy: "supabase",
    }).fetch(apiRequest);
  } finally {
    await handle?.close();
  }
}
