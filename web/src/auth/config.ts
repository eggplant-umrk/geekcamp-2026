// VITE_SUPABASE_URL と VITE_SUPABASE_ANON_KEY を読むのは、web/src/auth/ のこのファイルだけ。
// どちらも画面に入れてよい公開の値（Project URL と、公開用のキー）。
// 秘密の値（service_role など）は、画面には入れない。

/** Supabase に問い合わせるときの設定。 */
export interface AuthConfig {
  /** Project URL（例 https://<名前>.supabase.co）。最後のスラッシュは外す。 */
  supabaseUrl: string;
  /** 公開用のキー（anon / publishable）。`apikey` の見出しで送る。 */
  anonKey: string;
}

/** 値から設定を作る。どちらかが空なら null（ログインの設定が足りない）。 */
export function parseAuthConfig(
  url: string | undefined,
  anonKey: string | undefined,
): AuthConfig | null {
  const trimmedUrl = (url ?? "").trim().replace(/\/+$/, "");
  const trimmedKey = (anonKey ?? "").trim();
  if (!trimmedUrl || !trimmedKey) return null;
  return { supabaseUrl: trimmedUrl, anonKey: trimmedKey };
}

/** 今の設定。足りなければ null。 */
export const authConfig: AuthConfig | null = parseAuthConfig(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
);
