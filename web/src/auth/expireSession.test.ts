import { beforeEach, describe, expect, it } from "vitest";
import { expireSession, sessionExpired, signOut, tokenStore } from "./index";

// 401 を受けたときの「ログインが切れました」の出し分け。

const farFuture = Math.floor(Date.now() / 1000) + 3600;

describe("expireSession", () => {
  beforeEach(() => {
    signOut();
  });

  it("トークンが無いときは、呼んでも切れた印は立たない", () => {
    expect(sessionExpired()).toBe(false);
    expireSession();
    expect(sessionExpired()).toBe(false);
    expect(tokenStore.exists()).toBe(false);
  });

  it("トークンがあるときは、切れた印が立ち、トークンも消える", () => {
    tokenStore.set({ accessToken: "access-token-for-test", expiresAt: farFuture });
    expect(tokenStore.exists()).toBe(true);
    expireSession();
    expect(sessionExpired()).toBe(true);
    expect(tokenStore.exists()).toBe(false);
  });

  it("期限が切れたトークンの記録が残っているときも、切れた印が立つ", () => {
    tokenStore.set({ accessToken: "old-access-token-for-test", expiresAt: 1 });
    expireSession();
    expect(sessionExpired()).toBe(true);
    expect(tokenStore.exists()).toBe(false);
  });

  it("signOut のあとは、切れた印が外れる", () => {
    tokenStore.set({ accessToken: "access-token-for-test", expiresAt: farFuture });
    expireSession();
    expect(sessionExpired()).toBe(true);
    signOut();
    expect(sessionExpired()).toBe(false);
  });
});
