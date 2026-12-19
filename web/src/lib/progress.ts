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

/** 自動で送り直している間の一言（数字の一言の代わりに出す。本当にしていることを書く）。 */
export const RETRYING_LINE = "つながりが切れたので、もう一度送っています";

/** 予備の道（Supabase）に送っている間の一言。 */
export const FALLBACK_LINE = "予備の道から、もう一度送っています";

/**
 * 遅いと言い出す待ち時間（秒）。演出の数字なので numbers.md には書かない。
 * 数字は 10 秒ごろには 90 近くで止まって見える（SPEED_MS が 1.8 秒なので、約 10 秒で 89 になる）。
 * それより短いと、普通の通信（見本のモードの約 5 秒や、速い本物の診断）にも出てしまう。
 * 本物の診断は作り直しや自動の送り直しで長くなることがあり、止まって見えて押し直されるのを防ぐ。
 */
export const SLOW_AFTER_SEC = 10;

/** 時間がかかっているときの一言。まだ閾値に届かないなら null。 */
export const SLOW_LINE = "少し時間がかかっています。このままお待ちください";

/** 閾値を過ぎたら遅い一言、まだなら null。 */
export function slowLine(elapsedMs: number): string | null {
  return elapsedMs >= SLOW_AFTER_SEC * 1000 ? SLOW_LINE : null;
}

/**
 * 待ち時間に出す一言。送り直している間は、数字や時間に関係なく、いま送っている道の一言（本当にしていること）。
 * それ以外で、経過が閾値を過ぎたら遅い一言。elapsedMs を渡さなければ、遅い一言は出さない。
 */
export function waitingLine(
  percent: number,
  stage: "sending" | "retrying" | "fallback",
  elapsedMs = 0,
): string {
  if (stage === "retrying") return RETRYING_LINE;
  if (stage === "fallback") return FALLBACK_LINE;
  return slowLine(elapsedMs) ?? statusLine(percent);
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
