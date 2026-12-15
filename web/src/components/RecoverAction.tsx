import { isUnauthorized } from "../api/errors";

/**
 * エラーのあとに押すボタン。ふつうは「もう一度」。
 * ログインが切れた（401）ときは、取り直しても同じなので、「はじめへ戻る」にする。
 */
export function RecoverAction({
  error,
  onRetry,
  className,
}: {
  error: unknown;
  onRetry: () => void;
  className: string;
}) {
  if (isUnauthorized(error)) {
    return (
      <a href="#/" className={className}>
        はじめへ戻る
      </a>
    );
  }
  return (
    <button type="button" className={className} onClick={onRetry}>
      もう一度
    </button>
  );
}
