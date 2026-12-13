import { describe, expect, it } from "vitest";
import { githubResponseToEvidences } from "../evidence/github";
import githubReal from "../fixtures/real/github-user.json";
import {
  type FetchLike,
  fetchGithubRepositories,
  GITHUB_GRAPHQL_URL,
  GithubFetchError,
} from "./github";

const FAKE_TOKEN = "ghp_FAKE_TOKEN_FOR_TEST_0123456789";
const FAKE_USER_ID = "U_kgDOFAKE";

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: { query: string; variables: Record<string, string> };
}

/** 1 回目に利用者の ID、2 回目に見本の返事を返す偽の fetch。 */
function makeFetch(second: { status?: number; body?: unknown } = {}) {
  const calls: Call[] = [];
  const fetchFn: FetchLike = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: JSON.parse(init.body) });
    if (calls.length === 1) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { user: { id: FAKE_USER_ID } } }),
      };
    }
    const status = second.status ?? 200;
    return {
      ok: status === 200,
      status,
      json: async () => ("body" in second ? second.body : githubReal),
    };
  };
  return { fetchFn, calls };
}

describe("fetchGithubRepositories", () => {
  it("要求の URL・メソッド・Authorization・User-Agent・author の条件が正しい", async () => {
    const { fetchFn, calls } = makeFetch();
    await fetchGithubRepositories("eggplant-umrk", {
      env: { GITHUB_TOKEN: FAKE_TOKEN },
      fetch: fetchFn,
    });
    expect(calls).toHaveLength(2);
    for (const call of calls) {
      expect(call.url).toBe(GITHUB_GRAPHQL_URL);
      expect(call.method).toBe("POST");
      expect(call.headers.Authorization).toBe(`Bearer ${FAKE_TOKEN}`);
      expect(call.headers["User-Agent"]).toBeTruthy();
    }
    const second = calls[1];
    expect(second?.body.query).toContain("history(author: { id: $userId })");
    expect(second?.body.variables).toEqual({ login: "eggplant-umrk", userId: FAKE_USER_ID });
  });

  it("返事が今の根拠の関数を通る", async () => {
    const { fetchFn } = makeFetch();
    const response = await fetchGithubRepositories("eggplant-umrk", {
      env: { GITHUB_TOKEN: FAKE_TOKEN },
      fetch: fetchFn,
    });
    const evidences = githubResponseToEvidences(response);
    expect(evidences).toHaveLength(9);
    expect(evidences[0]?.kind).toBe("github_repo");
  });

  it("GitHub への呼び出しに、時間切れの印（signal）が付く", async () => {
    const signals: unknown[] = [];
    const fetchFn: FetchLike = async (_url, init) => {
      signals.push(init.signal);
      return {
        ok: true,
        status: 200,
        json: async () =>
          signals.length === 1 ? { data: { user: { id: FAKE_USER_ID } } } : githubReal,
      };
    };
    await fetchGithubRepositories("x", { env: { GITHUB_TOKEN: FAKE_TOKEN }, fetch: fetchFn });
    expect(signals).toHaveLength(2);
    expect(signals.every(Boolean)).toBe(true);
  });

  it("errors を含む返事はエラーになる", async () => {
    const { fetchFn } = makeFetch({ body: { errors: [{ message: "secret detail" }], data: null } });
    const promise = fetchGithubRepositories("x", {
      env: { GITHUB_TOKEN: FAKE_TOKEN },
      fetch: fetchFn,
    });
    await expect(promise).rejects.toThrow(GithubFetchError);
    await expect(promise).rejects.toThrow(/errors/);
    await expect(promise).rejects.not.toThrow(/secret detail/);
  });

  it("HTTP 401 はエラーになる", async () => {
    const { fetchFn } = makeFetch({ status: 401, body: { message: "Bad credentials" } });
    await expect(
      fetchGithubRepositories("x", { env: { GITHUB_TOKEN: FAKE_TOKEN }, fetch: fetchFn }),
    ).rejects.toThrow(/401/);
  });

  it("利用者の ID が取れない形（user が null）はエラーになる", async () => {
    const fetchFn: FetchLike = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: { user: null } }),
    });
    await expect(
      fetchGithubRepositories("nobody", { env: { GITHUB_TOKEN: FAKE_TOKEN }, fetch: fetchFn }),
    ).rejects.toThrow(/形が違います/);
  });

  it("接続に失敗してもトークンはエラーの文に出ない", async () => {
    const fetchFn: FetchLike = async () => {
      throw new Error(`boom ${FAKE_TOKEN}`);
    };
    const error = await fetchGithubRepositories("x", {
      env: { GITHUB_TOKEN: FAKE_TOKEN },
      fetch: fetchFn,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GithubFetchError);
    expect(String((error as Error).message)).not.toContain(FAKE_TOKEN);
  });

  it("壊れた形の返事は、根拠の関数がエラーにする", async () => {
    const { fetchFn } = makeFetch({ body: { data: { user: { login: "x" } } } });
    const response = await fetchGithubRepositories("x", {
      env: { GITHUB_TOKEN: FAKE_TOKEN },
      fetch: fetchFn,
    });
    expect(() => githubResponseToEvidences(response)).toThrow();
  });

  it("トークンが無いとエラーになり、fetch は呼ばれない", async () => {
    const { fetchFn, calls } = makeFetch();
    const error = await fetchGithubRepositories("x", { env: {}, fetch: fetchFn }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GithubFetchError);
    expect((error as Error).message).toContain("GITHUB_TOKEN");
    expect((error as Error).message).not.toContain(FAKE_TOKEN);
    expect(calls).toHaveLength(0);
  });
});
