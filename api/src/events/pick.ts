import type { Event, Level } from "@next-commit/shared";
import { wordsForInterest } from "./interest-words";
import { type Region, regionRank } from "./region";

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
  /** 住んでいる地方。答えていなければ null か無し（並びは今までどおり）。 */
  homeRegion?: Region | null;
};

/** 比べる前に、全角・半角と大文字・小文字をそろえる。 */
function normalize(text: string): string {
  return text.normalize("NFKC").trim().toLowerCase();
}

/** 英字と数字だけの短い語（AI・Web・LT・iOS など）は、単語の境界で比べる。rails・main に「ai」が当たらないように。 */
const SHORT_ASCII_WORD = /^[a-z0-9]{1,4}$/;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 語が、題名かタグのどれかに当たるか。 */
function matchesWord(haystacks: string[], word: string): boolean {
  if (SHORT_ASCII_WORD.test(word)) {
    const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(word)}($|[^a-z0-9])`);
    return haystacks.some((text) => pattern.test(text));
  }
  return haystacks.some((text) => text.includes(word));
}

/**
 * 興味のうち、タグか題名に合うものの数。
 * 選択肢の文は表（interest-words.ts）で語に写し、どれか 1 つが当たれば、その興味を 1 つと数える。
 */
function interestScore(event: Event, interests: string[]): number {
  const haystacks = [event.title, ...event.tags].map(normalize);
  const wanted = new Set(interests.map((word) => word.trim()).filter((word) => word.length > 0));
  let score = 0;
  for (const interest of wanted) {
    const words = wordsForInterest(interest)
      .map(normalize)
      .filter((word) => word.length > 0);
    if (words.some((word) => matchesWord(haystacks, word))) score += 1;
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
 * - 日付だけのもの（開始が日本時間の 0 時）は、開始の日が明日以降なら残す。
 *   開始の日が今日以前（今日開催・開催中）のものは、締切が先にあるときだけ、終わりの日（無ければ開始の日）の終わりまで残す
 */
function isStillAhead(event: Event, nowMs: number): boolean {
  // 締切（日付だけ）がもう過ぎたものは、まだ開催中でも出さない（取り込みは 1 日 1 回なので、その間に過ぎることがある）。
  if (event.deadline) {
    const deadlineMs = Date.parse(event.deadline);
    const deadlineEndMs = isJstMidnight(deadlineMs) ? deadlineMs + DAY_MS : deadlineMs;
    if (deadlineEndMs <= nowMs) return false;
  }
  const startMs = Date.parse(event.startsAt);
  if (!isJstMidnight(startMs)) return startMs > nowMs;
  // 日付だけのもので、開始の日が今日（日本時間）以前のものは、締切が先にあるときだけ残す。
  // 締切が無い件は、もう申し込めないことが多いため（例：12/19 開始の件が 12/19 の診断に出ていた）。
  if (jstDay(startMs) <= jstDay(nowMs) && !event.deadline) return false;
  const endMs = Date.parse(event.endsAt ?? event.startsAt);
  const endOfDayMs = isJstMidnight(endMs) ? endMs + DAY_MS : endMs;
  return endOfDayMs > nowMs;
}

/** 日本時間の日の番号（日付だけを比べるため）。 */
function jstDay(ms: number): number {
  return Math.floor((ms + JST_OFFSET_MS) / DAY_MS);
}

/**
 * もう始まっているか（画面の web/src/lib/eventTime.ts の formatEventWhen とそろえる）。
 * 日付だけのものは、開始の日が今日（日本時間）より前なら始まっている。時刻のあるものは、開始の時刻が過ぎていれば始まっている。
 */
function hasStarted(event: Event, nowMs: number): boolean {
  const startMs = Date.parse(event.startsAt);
  if (!isJstMidnight(startMs)) return startMs <= nowMs;
  return jstDay(startMs) < jstDay(nowMs);
}

/**
 * 先のイベントから、候補を最大 3 件選ぶ。
 * むずかしさが合うものを、興味に合う数の多い順に並べる。同じなら、住んでいる地方から近いもの・交通費が出るものを先に
 * （events/region.ts の regionRank）、次に、まだ始まっていないものを先に、その中で始まりの早い順にする。
 * むずかしさが合うものが 1 件も無いときは、先のイベント全部から選ぶ。
 */
export function pickEventCandidates(events: Event[], options: PickOptions): Event[] {
  const nowMs = Date.parse(options.now);
  const upcoming = events.filter((event) => isStillAhead(event, nowMs));
  const allowed = DIFFICULTIES_BY_LEVEL[options.level] ?? [];
  const fitting = upcoming.filter((event) => allowed.includes(event.difficulty));
  const pool = fitting.length > 0 ? fitting : upcoming;

  return pool
    .map((event) => ({
      event,
      score: interestScore(event, options.interests),
      started: hasStarted(event, nowMs),
      region: regionRank(event, options.homeRegion ?? null),
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.region - b.region ||
        // 興味に合う数が同じなら、まだ始まっていないものを先にする（始まっている件は開始日が早いので、上に来やすかった）。
        Number(a.started) - Number(b.started) ||
        Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt) ||
        a.event.id.localeCompare(b.event.id),
    )
    .slice(0, MAX_CANDIDATES)
    .map((item) => item.event);
}
