import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";

// ログインした本人の GitHub の login を引く口。
// トークンの claims（user_metadata・app_metadata）からは取らない。
// user_metadata はログインした本人が auth.updateUser({ data }) で書き換えられるので、他人の login を名乗れてしまう。

/** 利用者の ID から、本人の GitHub の login を返す。GitHub のログインでない・見つからなければ null。 */
export interface GithubLoginResolver {
  resolve(userId: string): Promise<string | null>;
}

/** 偽物。テストと手元用。logins は「userId → login」。 */
export function createFakeGithubLoginResolver(
  logins: Record<string, string | null>,
): GithubLoginResolver {
  return {
    async resolve(userId) {
      return Object.hasOwn(logins, userId) ? (logins[userId] ?? null) : null;
    },
  };
}

/**
 * DB の auth.identities から引く。表は Supabase の auth スキーマにあり、こちらの schema.ts には足さない。
 * identity_data は、Supabase がログインのときに GitHub から写す欄。
 * 要確認（本物の Supabase で確かめる）：利用者が updateUser で user_metadata.user_name を変えても、この値が変わらないこと。
 */
export function createDrizzleGithubLoginResolver<TSchema extends Record<string, unknown>>(
  db: PostgresJsDatabase<TSchema>,
): GithubLoginResolver {
  return {
    async resolve(userId) {
      const rows = await db.execute(
        sql`select identity_data->>'user_name' as login from auth.identities where user_id = ${userId} and provider = 'github' limit 1`,
      );
      const first = (rows as unknown as Array<{ login?: unknown }>)[0];
      const login = first?.login;
      return typeof login === "string" && login.trim() !== "" ? login.trim() : null;
    },
  };
}
