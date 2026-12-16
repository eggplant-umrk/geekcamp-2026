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
 */
export function formatEventStart(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    formatter.formatToParts(date).find((item) => item.type === type)?.value ?? "";
  return `${part("month")}/${part("day")}（${part("weekday")}）${part("hour")}:${part("minute")}`;
}
