import { z } from "zod";
import { type FailureReason, safeStatus } from "../failure-log";

// 本物の GitHub GraphQL の取得。fetch と env は引数で受け取る（テストで差し替える）。
// 返事は、evidence/github.ts の githubResponseToEvidences がそのまま受け付ける形で返す。
// 問い合わせの元は api/src/fixtures/real/github-query.graphql。

export const GITHUB_GRAPHQL_URL = "https://api.github.com/graphql";
export const GITHUB_USER_AGENT = "next-commit-api";

/** GitHub への 1 回の呼び出しを待つ時間（ミリ秒）。 */
export const GITHUB_TIMEOUT_MS = 5_000;

/** AbortSignal.timeout（型が見えないので globalThis から最小の型で取り出す）。 */
function timeoutSignal(ms: number): unknown {
  const abortSignal = (
    globalThis as unknown as { AbortSignal?: { timeout?: (ms: number) => unknown } }
  ).AbortSignal;
  return abortSignal?.timeout?.(ms);
}

/** 使う fetch の最小の形（api/ では DOM の型が見えないので、自分で書く）。 */
export type FetchLike = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    /** 時間切れで止める印（AbortSignal）。 */
    signal?: unknown;
  },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export interface GithubEnv {
  GITHUB_TOKEN?: string;
}

export interface GithubFetchOptions {
  env: GithubEnv;
  /** 既定は globalThis.fetch。 */
  fetch?: FetchLike;
}

// commit は、本人が持つ公開リポジトリの既定の枝の、全部の数を数える（Q28 の答え。2026/12/16、梅澤）。
// 作者が本人のものだけに絞る（Q14）と、AI（Claude Code など）が作った commit が 0 に見えるため、絞らない。
// 取るのはもともと本人が持つリポジトリ（ownerAffiliations: [OWNER]）だけなので、チームの人の commit はほとんど入らない。
// fork は取る側で除く（isFork: false）。あとで捨てる形だと、新しい 50 件が全部 fork の人は根拠が 0 件になるため。
// 根拠にする所（evidence/github.ts）でも、念のため fork を除く。
export const REPOSITORIES_QUERY = `query UserRepositories($login: String!) {
  user(login: $login) {
    login
    repositories(
      first: 50
      isFork: false
      privacy: PUBLIC
      ownerAffiliations: [OWNER]
      orderBy: { field: PUSHED_AT, direction: DESC }
    ) {
      nodes {
        name
        nameWithOwner
        url
        createdAt
        pushedAt
        isFork
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          nodes {
            name
          }
        }
        defaultBranchRef {
          target {
            ... on Commit {
              history {
                totalCount
              }
            }
          }
        }
        readme: object(expression: "HEAD:README.md") {
          id
        }
      }
    }
  }
}`;

/** 利用者が見つかったか（user が null でないか）だけを見る。中の形は evidence/github.ts が確かめる。 */
const UserFoundSchema = z.object({ data: z.object({ user: z.object({}).loose() }) });

const ErrorsSchema = z.array(z.unknown()).min(1);

/**
 * 値を含まない、分かる理由のエラー。
 * reason は、ログに出してよい理由の種類（failure-log.ts）。message は出さない。
 */
export class GithubFetchError extends Error {
  constructor(
    message: string,
    readonly reason: FailureReason = "github_unknown",
  ) {
    super(message);
    this.name = "GithubFetchError";
  }
}

function resolveFetch(options: GithubFetchOptions): FetchLike {
  if (options.fetch) return options.fetch;
  const global = (globalThis as unknown as { fetch?: FetchLike }).fetch;
  if (!global) throw new GithubFetchError("fetch が使えません", "github_connect_failed");
  return global;
}

/** GraphQL を 1 回呼び、JSON を返す。エラーの文にトークンや返事の全文は入れない。 */
async function postGraphql(
  fetchFn: FetchLike,
  token: string,
  query: string,
  variables: Record<string, string>,
): Promise<unknown> {
  let response: Awaited<ReturnType<FetchLike>>;
  try {
    response = await fetchFn(GITHUB_GRAPHQL_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": GITHUB_USER_AGENT,
      },
      body: JSON.stringify({ query, variables }),
      signal: timeoutSignal(GITHUB_TIMEOUT_MS),
    });
  } catch (error) {
    // 時間切れ（AbortSignal.timeout）かどうかだけを見分ける。エラーの文は残さない。
    const name = String((error as { name?: unknown } | null)?.name ?? "");
    throw new GithubFetchError(
      "GitHub に接続できませんでした",
      /timeout|abort/i.test(name) ? "github_timeout" : "github_connect_failed",
    );
  }
  if (response.status !== 200) {
    const status = safeStatus(response.status);
    throw new GithubFetchError(
      `GitHub が HTTP ${response.status} を返しました`,
      status === null ? "github_unknown" : `github_http_${status}`,
    );
  }
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new GithubFetchError("GitHub の返事が JSON ではありません", "github_bad_json");
  }
  if (typeof json === "object" && json !== null && "errors" in json) {
    const errors = ErrorsSchema.safeParse((json as { errors: unknown }).errors);
    if (errors.success) {
      const count = errors.data.length;
      throw new GithubFetchError(
        `GitHub の返事に errors が含まれています（${count} 件）`,
        "github_graphql_errors",
      );
    }
  }
  return json;
}

/**
 * login の公開リポジトリを取り、githubResponseToEvidences に渡せる返事を返す。
 * commit の数は、作者を問わず既定の枝の全部（Q28）。
 */
export async function fetchGithubRepositories(
  githubLogin: string,
  options: GithubFetchOptions,
): Promise<unknown> {
  const token = options.env.GITHUB_TOKEN;
  if (!token) {
    throw new GithubFetchError(
      "環境変数 GITHUB_TOKEN が設定されていません",
      "env_missing:GITHUB_TOKEN",
    );
  }
  const fetchFn = resolveFetch(options);

  const json = await postGraphql(fetchFn, token, REPOSITORIES_QUERY, { login: githubLogin });
  if (!UserFoundSchema.safeParse(json).success) {
    throw new GithubFetchError(
      "GitHub の返事の形が違います（利用者が見つかりません）",
      "github_bad_shape",
    );
  }
  return json;
}
