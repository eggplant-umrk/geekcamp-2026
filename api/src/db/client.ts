import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";

// 本物の DB につなぐ。この関数はテストで呼ばない（本物の DB は確かめていない）。
// Workers で動かすには nodejs_compat が要る（wrangler の設定は 5 番）。

export type Db = PostgresJsDatabase;

/** 1 つの実行に持つ接続の数。Workers は 1 回ごとに作り直すので少なくする。 */
const MAX_CONNECTIONS = 3;

/** DB と、その接続を閉じる関数。 */
export interface DbHandle {
  db: Db;
  /** 接続を閉じる。Workers では、返事を返したあとに ctx.waitUntil で呼ぶ。 */
  close: () => Promise<void>;
}

/**
 * 接続を作る。DATABASE_URL が無ければ、値を含まない文でエラーにする。
 * postgres は最初の問い合わせのときにつなぐので、問い合わせが無ければ接続は開かない。
 */
export function openDb(env: { DATABASE_URL?: string }): DbHandle {
  const url = env.DATABASE_URL;
  if (!url) {
    throw new Error("環境変数 DATABASE_URL が設定されていない");
  }
  // prepare: false は Supabase の接続プーラー（トランザクションモード、6543）向け。
  const client = postgres(url, { prepare: false, max: MAX_CONNECTIONS });
  return {
    db: drizzle(client),
    // 終わっていない問い合わせを 5 秒まで待ってから閉じる。閉じるのに失敗しても、返事には響かせない。
    close: () => client.end({ timeout: 5 }).catch(() => undefined),
  };
}

/** 接続を作る（閉じる関数が要らない所・テストの差し替え用）。 */
export function createDb(env: { DATABASE_URL?: string }): Db {
  return openDb(env).db;
}
