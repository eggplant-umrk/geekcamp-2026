import type { Event } from "@next-commit/shared";

/** 「12.21 SAT 13:00」の形。日本時間で出す。 */
export function formatEventDate(startsAt: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(startsAt));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("month")}.${get("day")} ${get("weekday").toUpperCase()} ${get("hour")}:${get("minute")}`;
}

/** 開き方。分からないときは出さない（null）。 */
export function formatLabel(format: Event["format"]): string | null {
  switch (format) {
    case "online":
      return "オンライン";
    case "offline":
      return "会場";
    case "hybrid":
      return "オンライン＋会場";
    default:
      return null;
  }
}

/** むずかしさ。分からないときは出さない（null）。 */
export function difficultyLabel(difficulty: Event["difficulty"]): string | null {
  switch (difficulty) {
    case "beginner":
      return "初心者向け";
    case "intermediate":
      return "中級";
    case "advanced":
      return "上級";
    default:
      return null;
  }
}
