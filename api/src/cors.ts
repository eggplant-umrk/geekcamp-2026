import type { MiddlewareHandler } from "hono";

// CORS（ブラウザから別の置き場所の画面が呼ぶときの許可）。
// 許す Origin は、決めた一覧にあるものだけ。`*` にしない。ログインは Bearer で Cookie を使わないので、
// credentials（Access-Control-Allow-Credentials）は付けない。
// 許していない Origin には、許可の見出しを付けない（プリフライトでも付けない）。

/** 手元の画面（web の vite の既定）の Origin。 */
export const LOCAL_ALLOWED_ORIGINS: readonly string[] = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

/** 許す見出し。 */
export const CORS_ALLOW_HEADERS = "Authorization, Content-Type";
/** 許すメソッド。 */
export const CORS_ALLOW_METHODS = "GET, POST, OPTIONS";
/** プリフライトの結果をブラウザが覚える秒数。 */
export const CORS_MAX_AGE_SECONDS = 600;

/**
 * 環境変数 ALLOWED_ORIGIN（カンマ区切りで複数可）を Origin の一覧にする。
 * 前後の空白と末尾の / を取り、空・`*`・文字列 `null` は捨てる。
 */
export function parseAllowedOrigins(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((item) => item.trim().replace(/\/+$/, ""))
    .filter((item) => item !== "" && item !== "*" && item !== "null");
}

/**
 * CORS の中間処理。ログインの確かめより前に付ける（プリフライトを 401 にしない）。
 * 許した Origin だけに見出しを付ける。OPTIONS は、ここで 204 を返して終える。
 */
export function createCorsMiddleware(allowedOrigins: readonly string[]): MiddlewareHandler {
  const allowed = new Set(allowedOrigins);
  return async (c, next) => {
    const origin = c.req.header("Origin");
    const isAllowed = origin !== undefined && allowed.has(origin);
    if (c.req.method === "OPTIONS") {
      const headers: Record<string, string> = { Vary: "Origin" };
      if (isAllowed) {
        headers["Access-Control-Allow-Origin"] = origin;
        headers["Access-Control-Allow-Methods"] = CORS_ALLOW_METHODS;
        headers["Access-Control-Allow-Headers"] = CORS_ALLOW_HEADERS;
        headers["Access-Control-Max-Age"] = String(CORS_MAX_AGE_SECONDS);
      }
      return new Response(null, { status: 204, headers });
    }
    await next();
    // エラーの返事（401 など）にも付ける。ブラウザが中身を読めるように。
    c.res.headers.append("Vary", "Origin");
    if (isAllowed) c.res.headers.set("Access-Control-Allow-Origin", origin);
  };
}
