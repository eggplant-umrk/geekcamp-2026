import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";

// 本物の DB につなぐ。この関数はテストで呼ばない（本物の DB は確かめていない）。
// Workers で動かすには nodejs_compat が要る（wrangler の設定は 5 番）。

export type Db = PostgresJsDatabase;

/** 1 つの実行に持つ接続の数。Workers は 1 回ごとに作り直すので少なくする。 */
const MAX_CONNECTIONS = 3;

/** 接続を作る。DATABASE_URL が無ければ、値を含まない文でエラーにする。 */
export function createDb(env: { DATABASE_URL?: string }): Db {
  const url = env.DATABASE_URL;
  if (!url) {
    throw new Error("環境変数 DATABASE_URL が設定されていない");
  }
  // prepare: false は Supabase の接続プーラー（トランザクションモード）向け。
  const client = postgres(url, { prepare: false, max: MAX_CONNECTIONS });
  return drizzle(client);
}
