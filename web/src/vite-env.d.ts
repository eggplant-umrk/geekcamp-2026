/// <reference types="vite/client" />

// 環境変数の型。値の説明は web/.env.example にある。
interface ImportMetaEnv {
  /** 取得先。"mock"（既定。MSW の見本）・"api"（本物の api/）・"demo"（発表用の見本。外へ問い合わせない）。 */
  readonly VITE_API_MODE?: string;
  /** 本物の api/ の置き場所。VITE_API_MODE=api のときに使う。 */
  readonly VITE_API_BASE_URL?: string;
  /**
   * 予備の診断の口（Supabase Edge Functions）の置き場所。VITE_API_MODE=api のときだけ使う。
   * 無い・空なら予備は使わない（Cloudflare に 2 回送って落ちたら、今のエラーの画面）。
   */
  readonly VITE_API_FALLBACK_URL?: string;
  /** Supabase の Project URL（公開してよい値）。VITE_API_MODE=api のログインに使う。 */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase の公開用のキー（anon / publishable。公開してよい値）。service_role は入れない。 */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
