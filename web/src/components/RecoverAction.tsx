import type { ErrorCode } from "@next-commit/shared";
import { ApiError, isUnauthorized } from "../api/errors";

/** 同じ入力を送り直しても同じ失敗になる code。質問へ戻って直す道を出す。 */
const BACK_TO_QUESTIONS: Partial<Record<ErrorCode, string>> = {
  no_evidence: "質問に戻る",
  forbidden_login: "名前を直す",
  invalid_answers: "質問に戻る",
  invalid_request: "質問に戻る",
};

/** 待つしかない code。ボタンもリンクも出さない。 */
const WAIT_ONLY: ReadonlySet<ErrorCode> = new Set(["rate_limited", "rate_limited_hourly"]);

/**
 * エラーのあとに出す次の一手。失敗の種類（ApiError の code）で出し分ける。
 * - ログインが切れた（401）：「はじめへ戻る」
 * - 入力を直す必要がある（no_evidence・forbidden_login・invalid_*）：質問へ戻るリンク
 * - 待つしかない（rate_limited・rate_limited_hourly）：何も出さない
 * - ほか（通信の失敗・GitHub や AI の一時の失敗など）：「もう一度」
 *
 * onQuestionsPage が true のときは、質問の画面の中なので、自分へのリンクは出さない
 * （答えは残っているので、直して「診断する」を押せばよい）。
 */
export function RecoverAction({
  error,
  onRetry,
  className,
  onQuestionsPage = false,
}: {
  error: unknown;
  onRetry: () => void;
  className: string;
  onQuestionsPage?: boolean;
}) {
  if (isUnauthorized(error)) {
    return (
      <a href="#/" className={className}>
        はじめへ戻る
      </a>
    );
  }

  const code = error instanceof ApiError ? error.code : undefined;
  if (code && WAIT_ONLY.has(code)) return null;

  if (code === "no_evidence") {
    return (
      <>
        <p className="w-full text-sm text-pretty">
          質問に答えるか、公開リポジトリを 1 つ作ると診断できます。
        </p>
        {onQuestionsPage ? null : (
          <a href="#/questions" className={className}>
            {BACK_TO_QUESTIONS.no_evidence}
          </a>
        )}
      </>
    );
  }

  const label = code ? BACK_TO_QUESTIONS[code] : undefined;
  if (label) {
    if (onQuestionsPage) return null;
    return (
      <a href="#/questions" className={className}>
        {label}
      </a>
    );
  }

  return (
    <button type="button" className={className} onClick={onRetry}>
      もう一度
    </button>
  );
}
