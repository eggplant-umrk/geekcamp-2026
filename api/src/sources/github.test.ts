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

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: { query: string; variables: Record<string, string> };
}

/** 見本の返事（または渡した返事）を返す偽の fetch。呼び出しは 1 回（Q28 で利用者の ID の問い合わせをやめた）。 */
function makeFetch(reply: { status?: number; body?: unknown } = {}) {
  const calls: Call[] = [];
  const fetchFn: FetchLike = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: JSON.parse(init.body) });
    const status = reply.status ?? 200;
    return {
      ok: status === 200,
      status,
      json: async () => ("body" in reply ? reply.body : githubReal),
    };
  };
  return { fetchFn, calls };
}

describe("fetchGithubRepositories", () => {
  it("要求の URL・メソッド・Authorization・User-Agent が正しく、author の条件は付けない（Q28）", async () => {
    const { fetchFn, calls } = makeFetch();
    await fetchGithubRepositories("eggplant-umrk", {
      env: { GITHUB_TOKEN: FAKE_TOKEN },
      fetch: fetchFn,
    });
    expect(calls).toHaveLength(1);
    for (const call of calls) {
      expect(call.url).toBe(GITHUB_GRAPHQL_URL);
      expect(call.method).toBe("POST");
      expect(call.headers.Authorization).toBe(`Bearer ${FAKE_TOKEN}`);
      expect(call.headers["User-Agent"]).toBeTruthy();
    }
    const only = calls[0];
    expect(only?.body.query).toContain("history {");
    expect(only?.body.query).not.toContain("author");
    // fork は取る側で除く（新しい 50 件が全部 fork でも、本人のリポジトリが取れる）。
    expect(only?.body.query).toContain("isFork: false");
    expect(only?.body.variables).toEqual({ login: "eggplant-umrk" });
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
      return { ok: true, status: 200, json: async () => githubReal };
    };
    await fetchGithubRepositories("x", { env: { GITHUB_TOKEN: FAKE_TOKEN }, fetch: fetchFn });
    expect(signals).toHaveLength(1);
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

  it("利用者が見つからない形（user が null）はエラーになる", async () => {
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
