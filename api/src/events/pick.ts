import type { Event, Level } from "@next-commit/shared";

/** レベルごとに受け入れるむずかしさの表。 */
export const DIFFICULTIES_BY_LEVEL: Record<Level, readonly Event["difficulty"][]> = {
  1: ["beginner", "unknown"],
  2: ["beginner", "unknown"],
  3: ["beginner", "intermediate", "unknown"],
  4: ["intermediate", "advanced", "unknown"],
  5: ["intermediate", "advanced", "unknown"],
};

/** 返す最大の件数。 */
export const MAX_CANDIDATES = 3;

export type PickOptions = {
  level: Level;
  interests: string[];
  /** 基準の日時（ISO 8601）。中で現在時刻を取らない。 */
  now: string;
};

/** 興味のうち、タグか題名に合うものの数。 */
function interestScore(event: Event, interests: string[]): number {
  const haystacks = [event.title, ...event.tags].map((text) => text.toLowerCase());
  const wanted = new Set(
    interests.map((word) => word.trim().toLowerCase()).filter((word) => word.length > 0),
  );
  let score = 0;
  for (const word of wanted) {
    if (haystacks.some((text) => text.includes(word))) score += 1;
  }
  return score;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 日本時間のちょうど 0 時か（掲示板の件のように、時刻が分からず日付だけのとき）。 */
function isJstMidnight(ms: number): boolean {
  return (ms + JST_OFFSET_MS) % DAY_MS === 0;
}

/**
 * まだ候補にしてよいイベントか。
 * - 時刻があるもの（connpass など）は、今までどおり、始まりが今より後のものだけ
 * - 日付だけのもの（開始が日本時間の 0 時）は、終わりの日（無ければ開始の日）の終わりまで残す。
 *   取り込み（events/challenge-board.ts）が「終了日が今日以降なら残す」のと、そろえるため。
 *   これが無いと、今日開催の件は、今日の 0 時を過ぎた時点で候補から落ちていた
 */
function isStillAhead(event: Event, nowMs: number): boolean {
  const startMs = Date.parse(event.startsAt);
  if (!isJstMidnight(startMs)) return startMs > nowMs;
  const endMs = Date.parse(event.endsAt ?? event.startsAt);
  const endOfDayMs = isJstMidnight(endMs) ? endMs + DAY_MS : endMs;
  return endOfDayMs > nowMs;
}

/**
 * 先のイベントから、候補を最大 3 件選ぶ。
 * むずかしさが合うものを、興味に合う数の多い順（同じなら始まりの早い順）に並べる。
 * むずかしさが合うものが 1 件も無いときは、先のイベント全部から選ぶ。
 */
export function pickEventCandidates(events: Event[], options: PickOptions): Event[] {
  const nowMs = Date.parse(options.now);
  const upcoming = events.filter((event) => isStillAhead(event, nowMs));
  const allowed = DIFFICULTIES_BY_LEVEL[options.level] ?? [];
  const fitting = upcoming.filter((event) => allowed.includes(event.difficulty));
  const pool = fitting.length > 0 ? fitting : upcoming;

  return pool
    .map((event) => ({ event, score: interestScore(event, options.interests) }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt) ||
        a.event.id.localeCompare(b.event.id),
    )
    .slice(0, MAX_CANDIDATES)
    .map((item) => item.event);
}
