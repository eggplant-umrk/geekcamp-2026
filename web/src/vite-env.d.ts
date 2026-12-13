/// <reference types="vite/client" />

// 環境変数の型。値の説明は web/.env.example にある。
interface ImportMetaEnv {
  /** 取得先。"mock"（既定。MSW の見本）・"api"（本物の api/）・"demo"（発表用の見本。外へ問い合わせない）。 */
  readonly VITE_API_MODE?: string;
  /** 本物の api/ の置き場所。VITE_API_MODE=api のときに使う。 */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
