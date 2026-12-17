// 失敗の「理由の種類」を 1 行のログに残す口。
// 診断は通ったが、AI の文の決まりが守られていなかった、という知らせ（praise_ で始まる種類）も、
// 同じ口で 1 行残す（type は "notice"。2026/12/16、梅澤）。
//
// 残すのは、決まった短い文字列の種類だけ（下の FAILURE_REASON_PATTERN に合うもの）。
// エラーの文（message）・SDK のエラーの本文・キー・トークン・利用者の文は、ここに渡さない。
// 合わない文字列が来たら、中身を出さずに "unknown" にする（うっかり渡しても漏れない）。
// 利用者に返す文は変えない（shared/ の決まった文のまま）。

/** 失敗の理由の種類。状態コードは数字だけ。環境変数は名前だけ（値は出さない）。 */
export type FailureReason =
  | `claude_http_${number}`
  | "claude_timeout"
  | "claude_request_failed"
  | "claude_invalid_output"
  | "claude_max_tokens"
  | `github_http_${number}`
  | "github_timeout"
  | "github_connect_failed"
  | "github_bad_json"
  | "github_bad_shape"
  | "github_graphql_errors"
  | "github_unknown"
  | "jwks_fetch_failed"
  | `env_missing:${string}`
  | "praise_level_mention"
  | "praise_json_key"
  | "praise_max_tokens_retried"
  | "attempts_unavailable"
  | "attempt_replayed";

/** 出してよい理由の形（許可の一覧）。環境変数の名前は大文字・数字・_ と区切りのカンマだけ。 */
export const FAILURE_REASON_PATTERN =
  /^(claude_http_[0-9]{3}|claude_timeout|claude_request_failed|claude_invalid_output|claude_max_tokens|github_http_[0-9]{3}|github_timeout|github_connect_failed|github_bad_json|github_bad_shape|github_graphql_errors|github_unknown|jwks_fetch_failed|praise_level_mention|praise_json_key|praise_max_tokens_retried|attempts_unavailable|attempt_replayed|env_missing:[A-Z][A-Z0-9_]*(,[A-Z][A-Z0-9_]*)*)$/;

export type FailureArea =
  | "claude"
  | "github"
  | "auth"
  | "config"
  | "praise"
  | "attempt"
  | "unknown";

/** 理由の種類から、どこで起きたか（area）を決める。 */
export function failureArea(reason: string): FailureArea {
  if (reason.startsWith("claude_")) return "claude";
  if (reason.startsWith("github_")) return "github";
  if (reason.startsWith("jwks_")) return "auth";
  if (reason.startsWith("env_missing:")) return "config";
  if (reason.startsWith("praise_")) return "praise";
  if (reason.startsWith("attempt")) return "attempt";
  return "unknown";
}

/** 状態コードを、100〜599 の数字 3 桁だけ受け取る。違えば null。 */
export function safeStatus(status: unknown): number | null {
  return typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599
    ? status
    : null;
}

/** 失敗を 1 件、ログに出す口（requestId は中で付く）。 */
export type FailureReporter = (reason: string) => void;

// 要求ごとの出力口。request-log の中間処理が、その要求の requestId を付けて結びつける。
// キーは Request か Hono の Context（body の上限の中間処理が Request を作り直すので、Context でも探せるようにする）。
const reporters = new WeakMap<object, FailureReporter>();

/** 要求（Request）に、失敗を出す口を結びつける。request-log の中間処理が呼ぶ。 */
export function bindFailureReporter(request: object, reporter: FailureReporter): void {
  reporters.set(request, reporter);
}

/** 要求に結びついた口で、失敗の理由を 1 行出す。口が無ければ何もしない。 */
export function reportFailure(request: object, reason: string): void {
  reporters.get(request)?.(reason);
}

/** ログの 1 行（JSON）にする。許可の形に合わない理由は "unknown"。 */
export function failureLine(requestId: string, reason: string): string {
  const safe = FAILURE_REASON_PATTERN.test(reason) ? reason : "unknown";
  return JSON.stringify({
    // praise_ と attempt_replayed は失敗ではなく知らせ（診断は通っている）。
    type: safe.startsWith("praise_") || safe === "attempt_replayed" ? "notice" : "failure",
    requestId,
    area: failureArea(safe),
    reason: safe,
  });
}
