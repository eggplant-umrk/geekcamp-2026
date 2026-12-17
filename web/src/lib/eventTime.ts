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
