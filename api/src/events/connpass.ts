import type { Event } from "@next-commit/shared";
import { EventSchema } from "@next-commit/shared";
import { z } from "zod";

// connpass API v2 のイベント検索の返事の形。shared/ の形ではないので、api/ の中だけで使う。
const ConnpassEventSchema = z.object({
  id: z.int().min(1),
  title: z.string().min(1),
  catch: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  url: z.url(),
  hash_tag: z.string().nullable().optional(),
  started_at: z.string().min(1),
  ended_at: z.string().min(1).nullable().optional(),
  address: z.string().nullable().optional(),
  place: z.string().nullable().optional(),
});

const ConnpassResponseSchema = z.object({
  events: z.array(ConnpassEventSchema),
});

type ConnpassDifficulty = Exclude<Event["difficulty"], "unknown">;

/** むずかしさを決める言葉の表（小文字で比べる）。 */
export const DIFFICULTY_KEYWORDS: Record<ConnpassDifficulty, readonly string[]> = {
  beginner: [
    "初心者",
    "初学者",
    "入門",
    "はじめて",
    "初めて",
    "ビギナー",
    "beginner",
    "もくもく",
    "未経験",
  ],
  intermediate: ["中級", "intermediate"],
  advanced: ["上級", "アドバンス", "advanced", "深掘り", "チューニング", "発展"],
};

/** 題名・キャッチから、タグとして拾う技術の言葉の表（小文字で比べる。値が表示用）。 */
export const TECH_WORDS: Record<string, string> = {
  python: "Python",
  react: "React",
  typescript: "TypeScript",
  go: "Go",
  web: "Web",
  機械学習: "機械学習",
  kubernetes: "Kubernetes",
};

/** 言葉の表に合うむずかしさを集める。 */
function matchDifficulties(text: string): ConnpassDifficulty[] {
  const lower = text.toLowerCase();
  const found: ConnpassDifficulty[] = [];
  for (const level of ["beginner", "intermediate", "advanced"] as const) {
    if (DIFFICULTY_KEYWORDS[level].some((word) => lower.includes(word))) found.push(level);
  }
  return found;
}

/**
 * むずかしさを決める。題名とタグ → キャッチ → 説明の順に見て、
 * 1 つだけに決まった段で採用する。複数に分かれたら unknown。
 */
export function decideDifficulty(
  title: string,
  tags: string[],
  catchCopy: string,
  description: string,
): Event["difficulty"] {
  for (const text of [`${title} ${tags.join(" ")}`, catchCopy, description]) {
    const found = matchDifficulties(text);
    if (found.length > 1) return "unknown";
    if (found[0]) return found[0];
  }
  return "unknown";
}

/** 題名から技術の言葉を拾い、hash_tag と合わせてタグにする。 */
function buildTags(title: string, catchCopy: string, hashTag: string): string[] {
  const tags = hashTag
    .split(/[,、\s]+/)
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
  const text = `${title} ${catchCopy}`.toLowerCase();
  for (const [word, label] of Object.entries(TECH_WORDS)) {
    // 英字だけの短い言葉は、別の語の一部に当たらないよう境界を見る。
    const hit = /^[a-z]+$/.test(word)
      ? new RegExp(`(^|[^a-z])${word}([^a-z]|$)`).test(text)
      : text.includes(word);
    if (hit) tags.push(label);
  }
  const seen = new Set<string>();
  return tags.filter((tag) => {
    const key = tag.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 開き方を決める。場所に「オンライン」があり、住所もあれば hybrid。 */
function decideFormat(place: string, address: string): Event["format"] {
  const online = /オンライン|online|zoom/i.test(place);
  if (online) return address.length > 0 ? "hybrid" : "online";
  if (place.length > 0 || address.length > 0) return "offline";
  return "unknown";
}

/**
 * connpass のイベント検索の返事を、イベントの配列にする。
 * 形が壊れていれば例外を投げる。
 */
export function connpassToEvents(response: unknown, fetchedAt: string): Event[] {
  const parsed = ConnpassResponseSchema.parse(response);
  return parsed.events.map((item) => {
    const place = (item.place ?? "").trim();
    const address = (item.address ?? "").trim();
    const catchCopy = item.catch ?? "";
    const tags = buildTags(item.title, catchCopy, item.hash_tag ?? "");
    const format = decideFormat(place, address);
    const venue = address.length > 0 ? address : place;
    return EventSchema.parse({
      id: `evt_connpass_${item.id}`,
      source: "connpass",
      sourceEventId: String(item.id),
      title: item.title,
      url: item.url,
      startsAt: item.started_at,
      endsAt: item.ended_at ?? null,
      format,
      place: (format === "offline" || format === "hybrid") && venue.length > 0 ? venue : null,
      tags,
      difficulty: decideDifficulty(item.title, tags, catchCopy, item.description ?? ""),
      fetchedAt,
    });
  });
}
