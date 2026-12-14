// 待ち時間の数字の進み方。本物の処理の進み具合ではなく、画面の演出。

/** 返事が来る前の数字の上限。100 にはしない。 */
export const WAITING_LIMIT = 90;
/** 返事が早すぎても、この時間は待ち時間を見せる。 */
export const MIN_WAIT_MS = 3500;
/** 返事が来てから、100 まで進める時間。 */
export const FINISH_MS = 700;

const SPEED_MS = 1800;

/** 返事を待っている間の数字。だんだん遅くなり、WAITING_LIMIT を超えない。 */
export function waitingPercent(elapsedMs: number): number {
  return WAITING_LIMIT * (1 - Math.exp(-Math.max(0, elapsedMs) / SPEED_MS));
}

/** 返事が来てからの数字。from から 100 へ。 */
export function finishingPercent(from: number, elapsedMs: number, durationMs: number): number {
  return from + (100 - from) * Math.min(1, Math.max(0, elapsedMs) / durationMs);
}

/** 数字に合わせた「今していること」の一言。 */
export function statusLine(percent: number): string {
  if (percent < 35) return "活動を読んでいます";
  if (percent < 65) return "根拠を数えています";
  return "ほめ言葉を書いています";
}

/** 光の粒を真ん中に集める強さ（0〜1）。終わりに近づくと集まる。 */
export function gatherStrength(percent: number): number {
  return Math.min(1, Math.max(0, (percent - 60) / 40));
}

/**
 * 動きを減らす設定（prefers-reduced-motion）のときの数字。
 * 演出を止めるので、数え上げない（0 のまま）。返事が来たら、最短の待ち時間も 100 へ進める動きも無しで、すぐ結果へ移る。
 * 返事が来るまでは 100 にしない。
 */
export function reducedMotionProgress(done: boolean): { percent: number; complete: boolean } {
  return done ? { percent: 100, complete: true } : { percent: 0, complete: false };
}
