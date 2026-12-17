import { ERROR_CODES } from "@next-commit/shared";
import type { MiddlewareHandler } from "hono";
import { bindFailureReporter, failureLine } from "./failure-log";

// 1 回の呼び出しごとに 1 行のログ（JSON 1 行）。本番は console.log（Workers のログに出る）。
//
// 残すもの（これだけ）：
//   要求の ID・道（パスだけ）・メソッド・かかった時間（ミリ秒）・結果（status と、エラーなら error code）
//   Cron は、種類・かかった時間・結果の数（requests・saved・failed）・status
//   失敗したときは別に 1 行（type: "failure"）：requestId・area・reason（決まった短い種類だけ。failure-log.ts）
//   AI の文の決まりが守られていなかったときも 1 行（type: "notice"。area は praise。reason は決まった種類だけ）
//
// 残さないもの（欄に足さない。足すときは梅澤に聞く）：
//   Authorization・Cookie などの見出し、body、クエリ、userId、GitHub の login、IP、User-Agent、
//   エラーの中身の文（例外の message・stack）、キー・トークン・接続文字列
//   パスの中の ID（知らない道は、文字数を制限して残す）

/** ログを 1 行ずつ受け取る口。テストでは偽の出力先を渡す。 */
export type RequestLogSink = (line: string) => void;

/** 本番の出力先。console.log（型が見えないので globalThis から取り出す）。 */
export const consoleLogSink: RequestLogSink = (line) => {
  const log = (globalThis as unknown as { console?: { log(message: string): void } }).console;
  log?.log(line);
};

/** 登録してある道。ここにある道はそのまま残し、ないものは短く切って残す。 */
export const KNOWN_PATHS: ReadonlySet<string> = new Set([
  "/api/health",
  "/api/questions",
  "/api/openapi.json",
  "/api/doc",
  "/api/diagnoses",
  "/api/diagnoses/latest",
  "/api/notebook",
]);

/** 知らない道を残すときの最大の文字数。 */
export const UNKNOWN_PATH_MAX_LENGTH = 40;
/** メソッドを残すときの最大の文字数。 */
const METHOD_MAX_LENGTH = 10;
/** 要求の ID として受け取る形（cf-ray など）。ほかは捨てて、自分で作る。 */
const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

/** crypto.randomUUID（型が見えないので globalThis から取り出す）。 */
function randomUuid(): string {
  const webCrypto = (globalThis as unknown as { crypto?: { randomUUID?: () => string } }).crypto;
  if (!webCrypto?.randomUUID) throw new Error("crypto.randomUUID が使えない");
  return webCrypto.randomUUID();
}

/** URL からパスだけを取り出す（クエリ・ハッシュは捨てる）。知らない道は短く切る。 */
export function loggedPath(url: string): string {
  const match = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*([^?#]*)/i.exec(url);
  const path = match?.[1] || "/";
  if (KNOWN_PATHS.has(path)) return path;
  return path.slice(0, UNKNOWN_PATH_MAX_LENGTH);
}

const ERROR_CODE_SET: ReadonlySet<string> = new Set(ERROR_CODES);

/** 返事の body が共通のエラーの形なら、その code を返す。違えば undefined。 */
async function readErrorCode(response: {
  clone(): { json(): Promise<unknown> };
}): Promise<string | undefined> {
  try {
    const body = (await response.clone().json()) as { error?: { code?: unknown } };
    const code = body?.error?.code;
    return typeof code === "string" && ERROR_CODE_SET.has(code) ? code : undefined;
  } catch {
    return undefined;
  }
}

export interface RequestLogOptions {
  sink: RequestLogSink;
  /** 今の時刻（ミリ秒）。テストでは決まったものを渡す。 */
  now?: () => number;
  /** 要求の ID を作る。省略すると crypto.randomUUID。 */
  newId?: () => string;
  /** 答えた口（cloudflare・supabase）。渡すと、1 行のログに servedBy として残す。 */
  servedBy?: string;
}

/**
 * 1 回の要求ごとに 1 行のログを出し、返事に X-Request-Id を付ける中間処理。
 * いちばん外側に付ける（CORS のプリフライト・ログイン前の 401 も 1 行出る）。
 */
export function createRequestLogMiddleware(options: RequestLogOptions): MiddlewareHandler {
  const now = options.now ?? Date.now;
  const newId = options.newId ?? randomUuid;
  return async (c, next) => {
    const started = now();
    const rayId = c.req.header("cf-ray");
    const requestId = rayId && REQUEST_ID_PATTERN.test(rayId) ? rayId : newId();
    // 失敗の理由の種類（failure-log.ts）は、同じ requestId を付けて、同じ出力先に 1 行ずつ出す。
    // 結びつけは Request と Context の両方に。bodyLimit が c.req.raw を作り直すので、
    // 後ろの onError は Context（要求の間ずっと同じ）で探す。ログインの確かめは Request で探す。
    const report = (reason: string) => options.sink(failureLine(requestId, reason));
    bindFailureReporter(c.req.raw, report);
    bindFailureReporter(c, report);
    await next();
    c.res.headers.set("X-Request-Id", requestId);
    const errorCode = c.res.status >= 400 ? await readErrorCode(c.res) : undefined;
    const line: Record<string, unknown> = {
      type: "request",
      requestId,
      method: c.req.method.slice(0, METHOD_MAX_LENGTH),
      path: loggedPath(c.req.url),
      durationMs: Math.max(0, now() - started),
      status: c.res.status,
    };
    if (errorCode) line.errorCode = errorCode;
    if (options.servedBy) line.servedBy = options.servedBy;
    options.sink(JSON.stringify(line));
  };
}

/** Cron の 1 回の結果（数だけ）。 */
export interface ScheduledCounts {
  status: string;
  requests: number;
  saved: number;
  failed: number;
}

/**
 * Cron（scheduled）を 1 回走らせ、1 行のログを出す。結果はそのまま返し、例外はそのまま投げ直す
 * （ログには例外の中身を入れない。status: "error" だけ）。
 */
export async function runLoggedScheduled<T extends ScheduledCounts>(
  kind: string,
  run: () => Promise<T>,
  options: { sink?: RequestLogSink; now?: () => number } = {},
): Promise<T> {
  const sink = options.sink ?? consoleLogSink;
  const now = options.now ?? Date.now;
  const started = now();
  try {
    const result = await run();
    sink(
      JSON.stringify({
        type: "scheduled",
        kind,
        durationMs: Math.max(0, now() - started),
        status: result.status,
        requests: result.requests,
        saved: result.saved,
        failed: result.failed,
      }),
    );
    return result;
  } catch (error) {
    sink(
      JSON.stringify({
        type: "scheduled",
        kind,
        durationMs: Math.max(0, now() - started),
        status: "error",
      }),
    );
    throw error;
  }
}
