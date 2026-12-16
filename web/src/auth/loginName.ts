import { GITHUB_LOGIN_MAX_LENGTH } from "@next-commit/shared";

// ログインした人の GitHub の名前を、アクセストークンの中身から読む。
// 質問の画面で、名前の欄に最初から入れておくためだけに使う（自分しか診断できないため）。
// 署名は確かめない。誰の名前で診断できるかは、api が auth.identities から引いた名前で決める
// （トークンの user_metadata は本人が書き換えられるので、api は使わない。api/src/auth/github-login.ts）。

const LOGIN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

/** base64url を文字列に戻す。読めなければ null。 */
function decodeBase64Url(part: string): string | null {
  try {
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
    return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

/** アクセストークン（JWT）から GitHub の名前を読む。無い・形が違うときは null。 */
export function loginFromAccessToken(token: string): string | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  const text = decodeBase64Url(payload);
  if (text === null) return null;
  let claims: unknown;
  try {
    claims = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof claims !== "object" || claims === null) return null;
  const meta = (claims as Record<string, unknown>).user_metadata;
  if (typeof meta !== "object" || meta === null) return null;
  const record = meta as Record<string, unknown>;
  for (const key of ["user_name", "preferred_username"]) {
    const value = record[key];
    if (
      typeof value === "string" &&
      value.length <= GITHUB_LOGIN_MAX_LENGTH &&
      LOGIN_PATTERN.test(value)
    ) {
      return value;
    }
  }
  return null;
}
