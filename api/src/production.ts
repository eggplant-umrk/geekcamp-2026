import { errorResponse } from "@next-commit/shared";
import { Hono } from "hono";
import { createAnthropicClient } from "./ai/client";
import {
  createPraiseWriter,
  GLOBAL_DAILY_CALL_LIMIT,
  type PraiseWriter,
  withGlobalUsageLimit,
} from "./ai/praise";
import { createApp } from "./app";
import { type AccessTokenVerifier, createBearerAuth } from "./auth";
import { createDrizzleGithubLoginResolver, type GithubLoginResolver } from "./auth/github-login";
import { createSupabaseJwtVerifier } from "./auth/supabase-jwt";
import { parseAllowedOrigins } from "./cors";
import { createDb, type Db, openDb } from "./db/client";
import { createDrizzleAttemptStore, type ServedBy } from "./diagnosis/attempts";
import { DiagnosisError } from "./diagnosis/errors";
import { createDiagnosisRunner, type ProductionRunnerDeps } from "./diagnosis/runner";
import type { ActivitySource } from "./diagnosis/sources";
import { reportFailure } from "./failure-log";
import {
  BOARD_SOURCE,
  type BoardFetcher,
  type BoardIngestResult,
  createBoardFetcher,
  runBoardIngest,
} from "./ingest/challenge-board";
import {
  type ConnpassFetcher,
  createConnpassApiFetcher,
  DEFAULT_KEYWORDS,
  type IngestResult,
  type IngestRunLog,
  runConnpassIngest,
} from "./ingest/connpass";
import { consoleLogSink, createRequestLogMiddleware } from "./request-log";
import { type FetchLike, fetchGithubRepositories, GithubFetchError } from "./sources/github";
import { createDrizzleDiagnosisStore, createDrizzleEventStore } from "./store/drizzle";
import {
  createDrizzleDiagnosisRequestLimiter,
  createDrizzleIngestRunLog,
  createDrizzleUsageLimiter,
} from "./store/drizzle-usage";
import type { EventStore } from "./store/events";

// 本番（Cloudflare Workers）の部品の組み立て。env から本物の部品を作る。
// ここには見本・偽物・固定の利用者に戻る道を作らない。必要な環境変数が欠けたら、503 を返すか投げる。
// 環境変数の値は、表示・ログ・エラーの文に入れない（名前だけ）。

/** Workers の env（Cloudflare の secret）。値は秘密なので、名前だけをここに書く。 */
export interface ProductionEnv {
  /** Claude のキー（ほめ文を書く）。 */
  ANTHROPIC_API_KEY?: string;
  /** GitHub のトークン（公開リポジトリの取得）。 */
  GITHUB_TOKEN?: string;
  /** Supabase の URL（ログインの JWT の issuer と JWKS の置き場所。秘密ではないが secret にまとめる）。 */
  SUPABASE_URL?: string;
  /** Postgres の接続文字列（Supabase の接続プーラー）。 */
  DATABASE_URL?: string;
  /** connpass API のキー（毎日の取り込みだけが使う）。 */
  CONNPASS_API_KEY?: string;
  /** 毎日の取り込みの取得元。challenge_board か connpass。無ければ challenge_board。 */
  EVENTS_SOURCE?: string;
  /** チャレンジ掲示板の JSON の URL（秘密ではない）。無ければ、コードの既定の URL。 */
  CHALLENGE_BOARD_EVENTS_URL?: string;
  /** 画面の置き場所の Origin（Cloudflare Pages の URL）。カンマで複数も可。値は秘密ではないが、他と同じく secret で入れる。 */
  ALLOWED_ORIGIN?: string;
}

/** 診断の API（fetch）に要る環境変数の名前。 */
export const API_ENV_NAMES = [
  "ANTHROPIC_API_KEY",
  "GITHUB_TOKEN",
  "SUPABASE_URL",
  "DATABASE_URL",
  "ALLOWED_ORIGIN",
] as const;

/** 空・空白だけの値も「無い」とみなして、欠けている名前の一覧を返す。値は返さない。 */
export function missingEnvNames(
  env: ProductionEnv,
  names: readonly (keyof ProductionEnv)[],
): string[] {
  return names.filter((name) => {
    const value = env[name];
    return typeof value !== "string" || value.trim() === "";
  });
}

/** テストで差し替える口。本番では何も渡さない。 */
export interface ProductionOverrides {
  db?: Db;
  verifier?: AccessTokenVerifier;
  /** 本人の GitHub の login を引く口。本番は DB の auth.identities。 */
  githubLoginResolver?: GithubLoginResolver;
  /** GitHub への fetch。 */
  githubFetch?: FetchLike;
  now?: () => Date;
  /** 要求を受けた口（記録に残す）。省略すると cloudflare。予備の口（Supabase）は supabase を渡す。 */
  servedBy?: ServedBy;
}

type AppFetch = ReturnType<typeof createApp>["fetch"];

type AppRequest = ReturnType<typeof createApp>["request"];

/** 本番の入り口の app。fetch が本番で使う口、request はテストで道の名前から呼ぶ口。 */
export interface ProductionApp {
  fetch: (request: Parameters<AppFetch>[0]) => ReturnType<AppFetch>;
  request: (...args: Parameters<AppRequest>) => ReturnType<AppRequest>;
}

// Supabase の JWKS は、同じ isolate の中で使い回す（毎回取りに行かない）。
// 鍵は接続を持たない普通のデータなので、リクエストをまたいで持ってよい。DB の接続は持たない。
const verifiers = new Map<string, AccessTokenVerifier>();

function getVerifier(supabaseUrl: string): AccessTokenVerifier {
  let verifier = verifiers.get(supabaseUrl);
  if (!verifier) {
    verifier = createSupabaseJwtVerifier({ env: { SUPABASE_URL: supabaseUrl }, now: Date.now });
    verifiers.set(supabaseUrl, verifier);
  }
  return verifier;
}

/** crypto.randomUUID（型が見えないので globalThis から取り出す）。 */
function randomUuid(): string {
  const webCrypto = (globalThis as unknown as { crypto?: { randomUUID?: () => string } }).crypto;
  if (!webCrypto?.randomUUID) throw new Error("crypto.randomUUID が使えない");
  return webCrypto.randomUUID();
}

/**
 * GitHub は本物。Zenn・Qiita は今は取らず、空として扱う。
 * 理由：記事の本物の取得は plan.md で「余裕があれば」で、診断のときの取得の口がまだ無い。
 * 見本の記事を本物の利用者に混ぜないため、見本ではなく空にする（記事の根拠が 0 件になるだけ）。
 */
export function createProductionActivitySource(
  env: ProductionEnv,
  fetchFn?: FetchLike,
): ActivitySource {
  return {
    async fetchActivity(githubLogin) {
      let github: unknown;
      try {
        github = await fetchGithubRepositories(githubLogin, { env, fetch: fetchFn });
      } catch (error) {
        // 理由の文は返さず、決まった文にする。ログには理由の種類だけを渡す。
        throw new DiagnosisError(
          "github_unavailable",
          error instanceof GithubFetchError ? error.reason : "github_unknown",
        );
      }
      return { github, zenn: { articles: [] }, qiita: [] };
    },
  };
}

/** 書き手を、初めて writePraise が呼ばれたときに作る（作るのは 1 回だけ）。 */
export function lazyPraiseWriter(create: () => PraiseWriter): PraiseWriter {
  let writer: PraiseWriter | undefined;
  return {
    writePraise: (input) => {
      writer ??= create();
      return writer.writePraise(input);
    },
  };
}

/**
 * 本番の app を作る。ログインは Bearer ＋ 本物の Supabase の確かめだけ（X-Debug-User-Id は見ない）。
 * 必要な環境変数が欠けていたら、見本に戻らずに、全部の道で 503 `misconfigured` を返す。
 * DB の接続はリクエストごとに作る（Workers は接続を持ち越せないため）ので、この関数もリクエストごとに呼ぶ。
 */
export function createProductionApp(
  env: ProductionEnv,
  overrides: ProductionOverrides = {},
): ProductionApp {
  const missing = missingEnvNames(env, API_ENV_NAMES);
  // 空ではなくても、整えたあとに 1 つも残らない（`*` だけなど）ときは、欠けているのと同じ。
  const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGIN);
  if (allowedOrigins.length === 0 && !missing.includes("ALLOWED_ORIGIN")) {
    missing.push("ALLOWED_ORIGIN");
  }
  if (missing.length > 0) {
    // 欠けている名前は返事に出さない（決まった文だけ）。
    const broken = new Hono();
    broken.use("*", createRequestLogMiddleware({ sink: consoleLogSink }));
    // ログには、足りない環境変数の名前だけを出す（値は出さない。名前は API_ENV_NAMES のものだけ）。
    const reason = `env_missing:${missing.join(",")}`;
    broken.all("*", (c) => {
      reportFailure(c, reason);
      return c.json(errorResponse("misconfigured"), 503);
    });
    return {
      fetch: (request) => broken.fetch(request),
      request: (...args) => broken.request(...args),
    };
  }

  const now = overrides.now ?? (() => new Date());
  // 答えた口。DB の記録（diagnosis_attempts.served_by）と 1 行のログに残す。
  const servedBy = overrides.servedBy ?? "cloudflare";
  const db = overrides.db ?? createDb(env);
  const store = createDrizzleDiagnosisStore(db);
  // 1 人 1 日の上限に、全員の合計の 1 日の上限を重ねる（どちらも DB で数える）。
  const limiter = withGlobalUsageLimit(
    createDrizzleUsageLimiter(db, { now }),
    createDrizzleUsageLimiter(db, { now, limitPerDay: GLOBAL_DAILY_CALL_LIMIT }),
  );
  // 2 つの上限（Claude の 1 日の回数・診断の要求の 1 時間の回数）は、型で渡し忘れを防ぐ。
  const runnerDeps: ProductionRunnerDeps = {
    activity: createProductionActivitySource(env, overrides.githubFetch),
    events: createDrizzleEventStore(db),
    // 書き手（Claude の client を含む）は、診断の道で初めて要るときに作る。
    // Worker は要求ごとに app を作るので、health・questions・ネタ帳でも毎回作っていた。
    praiseWriter: lazyPraiseWriter(() =>
      createPraiseWriter({ client: createAnthropicClient(env), limiter }),
    ),
    limiter,
    requestLimiter: createDrizzleDiagnosisRequestLimiter(db, { now }),
    // 送り直しで 2 回数えない・AI を 2 回呼ばないための記録。表が無ければ、記録なしで今までどおり動く。
    attempts: createDrizzleAttemptStore(db),
    servedBy,
    store,
    now: () => now().toISOString(),
    newId: () => `diag_${randomUuid()}`,
  };
  const runner = createDiagnosisRunner(runnerDeps);
  const verifier = overrides.verifier ?? getVerifier(env.SUPABASE_URL as string);
  const app = createApp({
    store,
    runner,
    auth: createBearerAuth(verifier),
    allowedOrigins,
    requestLog: consoleLogSink,
    servedBy,
    // 本番は OpenAPI の文書を出さない（点検の ②、2026/12/19）。
    exposeDoc: false,
    // 本番は必ず付ける（診断できるのは本人の login だけ。引けなければ 403）。
    githubLoginResolver: overrides.githubLoginResolver ?? createDrizzleGithubLoginResolver(db),
  });
  return {
    fetch: (request) => app.fetch(request),
    request: (...args) => app.request(...args),
  };
}

/** scheduled の差し替え口（テスト用）。 */
export interface ScheduledOverrides {
  fetcher?: ConnpassFetcher;
  /** 掲示板の取得（EVENTS_SOURCE が challenge_board のとき）。 */
  boardFetcher?: BoardFetcher;
  store?: EventStore;
  runLog?: IngestRunLog;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
}

/** setTimeout の型は入っていないので、globalThis から最小の型で取り出す。 */
const timer = globalThis as unknown as {
  setTimeout: (callback: () => void, ms: number) => unknown;
};

/** 取り込みの記録で使う source の名前。 */
export const CONNPASS_SOURCE = "connpass";

/** 取り込みの取得元。 */
export type EventsSource = "challenge_board" | "connpass";

/** EVENTS_SOURCE を読む。無い・空は challenge_board。知らない値は、値を書かずに投げる。 */
export function resolveEventsSource(env: ProductionEnv): EventsSource {
  const value = (env.EVENTS_SOURCE ?? "").trim();
  if (value === "" || value === "challenge_board") return "challenge_board";
  if (value === "connpass") return "connpass";
  throw new Error("EVENTS_SOURCE は challenge_board か connpass にしてください");
}

/** 取り込みの結果。connpass の結果か、掲示板の結果（件数の内訳つき）。 */
export type ScheduledIngestResult = IngestResult | BoardIngestResult;

/**
 * 毎日の取り込み。EVENTS_SOURCE で選んだ 1 つだけが動く（もう一方は読まない）。
 * challenge_board（既定）：掲示板の公開 JSON を 1 回読む。キーは要らない。
 * connpass：本物の取得（CONNPASS_API_KEY）。12 秒の待ちは、Workers では setTimeout で待つ。
 * 環境変数が欠けていたら、値を含まない文で投げる（Cron の失敗として見える）。
 */
export async function runScheduledIngest(
  env: ProductionEnv,
  overrides: ScheduledOverrides = {},
): Promise<ScheduledIngestResult> {
  const source = resolveEventsSource(env);
  // 差し替えが全部そろっているテストでは、環境変数は要らない。
  const needsDb = !(overrides.store && overrides.runLog);
  const needsKey = source === "connpass" && !overrides.fetcher;
  const names: (keyof ProductionEnv)[] = [];
  if (needsKey) names.push("CONNPASS_API_KEY");
  if (needsDb) names.push("DATABASE_URL");
  const missing = missingEnvNames(env, names);
  if (missing.length > 0) {
    throw new Error(`取り込みに要る環境変数が足りない: ${missing.join(", ")}`);
  }

  const handle = needsDb ? openDb(env) : null;
  const db = handle?.db ?? null;
  const store = overrides.store ?? (db ? createDrizzleEventStore(db) : null);
  const runLogSource = source === "connpass" ? CONNPASS_SOURCE : BOARD_SOURCE;
  const runLog = overrides.runLog ?? (db ? createDrizzleIngestRunLog(db, runLogSource) : null);
  if (!store || !runLog) {
    await handle?.close();
    throw new Error("取り込みの保存先を作れない");
  }
  const now = overrides.now ?? (() => new Date());
  try {
    if (source === "challenge_board") {
      return await runBoardIngest({
        fetcher:
          overrides.boardFetcher ??
          createBoardFetcher(
            env.CHALLENGE_BOARD_EVENTS_URL ? { url: env.CHALLENGE_BOARD_EVENTS_URL } : {},
          ),
        store,
        runLog,
        now,
      });
    }
    return await runConnpassIngest({
      fetcher:
        overrides.fetcher ?? createConnpassApiFetcher({ apiKey: env.CONNPASS_API_KEY as string }),
      store,
      runLog,
      now,
      sleep:
        overrides.sleep ?? ((ms) => new Promise<void>((resolve) => timer.setTimeout(resolve, ms))),
      keywords: DEFAULT_KEYWORDS,
    });
  } finally {
    // 取り込みが終わったら、DB の接続を閉じる（Workers は接続を持ち越せない）。
    await handle?.close();
  }
}
