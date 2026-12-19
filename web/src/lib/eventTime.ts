const formatter = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  month: "numeric",
  day: "numeric",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * イベントの日時を「12/18（金）18:30」の形で返す（日本時間）。
 * 月と日は 0 を付けない。時と分は 2 けた。機械の時間帯には左右されない。
 *
 * 時刻が分からないイベント（掲示板の取り込みは日付だけなので、
 * 日本時間の 0:00 を入れている）は、「12/18（金）」と日付だけを出す。
 * shared/ の Event には時刻の有無を表す項目が無く、形を変えずに済ませるため、
 * 「日本時間でちょうど 0:00」を「時刻なし」とみなす。
 * （本当に 0:00 開始のイベントは、まず無いので許す）
 */
export function formatEventStart(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    formatter.formatToParts(date).find((item) => item.type === type)?.value ?? "";
  const day = `${part("month")}/${part("day")}（${part("weekday")}）`;
  if (part("hour") === "00" && part("minute") === "00") return day;
  return `${day}${part("hour")}:${part("minute")}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 日本時間の日の番号（1970-01-01 からの日数）。 */
function jstDayNumber(ms: number): number {
  return Math.floor((ms + JST_OFFSET_MS) / DAY_MS);
}

/**
 * おすすめのイベントの横に出す日付の文。出すものが無いときは null。
 * - まだ始まっていない：開始の日時（formatEventStart）
 * - もう始まっている（日付だけの件は、開始の日が今日より前。時刻のある件は、開始の時刻が今より前）：
 *   締切があれば「締切 12/25（金）まで」。締切も無ければ出さない（null）
 *   開始の日だけを出すと、もう終わったように見えるため（2026/12/19、梅澤）
 */
export function formatEventWhen(
  event: { startsAt: string; deadline?: string | null },
  nowMs: number,
): string | null {
  const startMs = Date.parse(event.startsAt);
  if (Number.isNaN(startMs)) return formatEventStart(event.startsAt);
  const dateOnly = (startMs + JST_OFFSET_MS) % DAY_MS === 0;
  const started = dateOnly ? jstDayNumber(startMs) < jstDayNumber(nowMs) : startMs <= nowMs;
  if (!started) return formatEventStart(event.startsAt);
  if (!event.deadline) return null;
  return `締切 ${formatEventStart(event.deadline)} まで`;
}
