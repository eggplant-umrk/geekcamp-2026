import { isNotFound } from "../api/errors";
import { Backdrop } from "./Backdrop";
import { RecoverAction } from "./RecoverAction";

/** 明るい画面の、線で囲んだボタン（押しやすい高さ）。 */
export const outlineAction =
  "inline-flex min-h-11 items-center justify-center rounded-sm border border-foreground/60 bg-transparent px-4 text-sm font-bold transition-colors hover:bg-foreground/5";

/** 診断がまだ無い人の画面。エラーではなく、次にやること（質問に答える）を大きく出す。 */
export function NoDiagnosis() {
  return (
    <section className="flex flex-col items-start gap-6 py-4">
      <Backdrop />
      <h1 className="text-3xl font-black tracking-tight text-balance sm:text-5xl">
        まだ診断していません
      </h1>
      <p className="text-base text-pretty">
        質問に答えると、ほめられる点と、次にやることが見つかります。
      </p>
      <a
        href="#/questions"
        className="inline-flex h-14 w-full items-center justify-center rounded-sm bg-foreground px-10 text-lg font-black tracking-widest text-background transition-opacity hover:opacity-85 sm:w-auto"
      >
        診断する
      </a>
    </section>
  );
}

/**
 * 診断の結果を取れなかったときの画面。
 * 診断がまだ無い人（404）は「まだ診断していません」、ほかは ApiError の message をそのまま出す。
 */
export function DiagnosisError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  if (isNotFound(error)) return <NoDiagnosis />;
  return (
    <div role="alert" className="flex flex-col items-start gap-3">
      <p>診断の結果を取れませんでした：{error.message}</p>
      <RecoverAction error={error} onRetry={onRetry} className={outlineAction} />
    </div>
  );
}
