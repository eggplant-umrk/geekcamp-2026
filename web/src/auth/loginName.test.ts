import { describe, expect, it } from "vitest";
import { loginFromAccessToken } from "./loginName";

// 見本のトークン（署名は偽物。中身だけ読む）。日本語も入れられるよう UTF-8 にしてから base64url にする。
const b64url = (value: unknown) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const tokenWith = (claims: unknown) =>
  `${b64url({ alg: "ES256" })}.${b64url(claims)}.fake-signature`;

describe("loginFromAccessToken", () => {
  it("user_metadata.user_name を返す", () => {
    expect(loginFromAccessToken(tokenWith({ user_metadata: { user_name: "octocat" } }))).toBe(
      "octocat",
    );
  });

  it("user_name が無ければ preferred_username を返す", () => {
    expect(
      loginFromAccessToken(tokenWith({ user_metadata: { preferred_username: "example-user" } })),
    ).toBe("example-user");
  });

  it("GitHub の名前の形でなければ入れない（長すぎる・記号・HTML）", () => {
    for (const bad of ["a".repeat(40), "-a", "a b", "<script>", "日本語", ""]) {
      expect(loginFromAccessToken(tokenWith({ user_metadata: { user_name: bad } }))).toBeNull();
    }
  });

  it("壊れたトークン・中身が無いときは null", () => {
    for (const bad of [
      "",
      "abc",
      "a.b.c",
      "a.!!!.c",
      tokenWith({}),
      tokenWith("x"),
      tokenWith(null),
    ]) {
      expect(loginFromAccessToken(bad)).toBeNull();
    }
  });
});
