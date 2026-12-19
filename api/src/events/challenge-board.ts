import type { Event } from "@next-commit/shared";
import { EventSchema, HttpUrlSchema } from "@next-commit/shared";
import { z } from "zod";
import { TRAVEL_SUPPORT_TAG } from "./region";

// チャレンジ掲示板の公開 JSON（items.json）を、イベントの配列にする。
// 形は掲示板の側のもので、shared/ の形ではないので、api/ の中だけで使う。
// 1 件の形が合わなければ、その件だけ飛ばす。最上位の形が違えば、例外を投げる（全部を失敗にする）。

/** 取り込む kind（初めての人が出る場に近いもの。Q35）。 */
export const BOARD_KINDS: readonly string[] = ["ハッカソン", "コンテスト", "技術イベント"];

/** 保存する件数の上限（値は docs/numbers.md）。近い日付のものから残す。 */
export const MAX_BOARD_EVENTS = 200;

const BoardTopSchema = z.object({
  version: z.literal(1),
  items: z.array(z.unknown()),
});

// 1 件。使う項目だけを見て、足りない・型が違う項目があればその件を飛ばす。
const BoardItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  kind: z.string(),
  format: z.string().optional(),
  venues: z
    .array(z.object({ pref: z.string().optional(), city: z.string().optional() }))
    .optional(),
  difficulty: z.number().optional(),
  url: z.string().optional(),
  /** 分野外の印。true の件は入れない。 */
  offTopic: z.boolean().optional(),
  /** 募集の締切（YYYY-MM-DD）。今日より前の件は入れない。 */
  deadline: z.string().optional(),
  eventStart: z.string().optional(),
  eventEnd: z.string().optional(),
  tags: z.array(z.string()).nullable().optional(),
  /** 交通費の説明（例：「支給：交通費支給、…」「一部支給：…」「公式に記載なし」）。 */
  travel: z.string().nullable().optional(),
  /** 特典（例：「交通費支給」「宿泊支給」）。文でないものは見ない。 */
  perks: z.array(z.unknown()).nullable().optional(),
});
type BoardItem = z.infer<typeof BoardItemSchema>;

/** 飛ばした件の数。理由ごと。 */
export interface BoardSkipCounts {
  /** 形が合わない（項目の型・id の形・Event の形）。 */
  invalid: number;
  /** 取らない kind。 */
  kind: number;
  /** url が無い。 */
  noUrl: number;
  /** url が http・https ではない（javascript: など）。 */
  badUrl: number;
  /** 掲示板が分野外とした（offTopic が true）。 */
  offTopic: number;
  /** 募集の締切（deadline）が今日より前。 */
  deadlinePassed: number;
  /** eventStart が無い。 */
  noStart: number;
  /** もう終わった。 */
  ended: number;
  /** 同じ ID が前にあった。 */
  duplicate: number;
}

export interface BoardConversion {
  events: Event[];
  /** items の件数。 */
  total: number;
  skipped: BoardSkipCounts;
  /** 上限で落とした件数。 */
  truncated: number;
}

/** 日本時間の日付（YYYY-MM-DD）。 */
function jstDate(iso: string): string {
  return new Date(Date.parse(iso) + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 締切（YYYY-MM-DD）を Event の deadline にする。日付だけなので、日本時間の 0 時を入れる。
 * 無い・形が違う・暦に無い日（2027-02-30 など）は「分からない」（null）にする。
 * 締切が読めないだけで、イベントそのものは落とさない。
 */
export function boardDeadline(raw: string | undefined): string | null {
  if (!raw || !DATE.test(raw)) return null;
  const value = `${raw}T00:00:00+09:00`;
  return EventSchema.shape.deadline.safeParse(value).success ? value : null;
}

/** 特典のうち、交通費か宿泊が出ることを表すもの。 */
const TRAVEL_PERK = /交通費|宿泊/;

/**
 * 交通費か宿泊が出る件か。特典に「交通費支給」「宿泊支給」などがあるか、交通費の説明が「支給：」「一部支給：」で始まる。
 * 「一部支給」も入れる：掲示板の一部支給は、遠方の人への交通費や、宿泊の無料など、遠くから出る人の負担を減らすものが多いため。
 */
export function boardHasTravelSupport(item: {
  travel?: string | null | undefined;
  perks?: unknown[] | null | undefined;
}): boolean {
  const perks = (item.perks ?? []).filter((perk): perk is string => typeof perk === "string");
  if (perks.some((perk) => TRAVEL_PERK.test(perk))) return true;
  const travel = (item.travel ?? "").trim();
  return travel.startsWith("支給") || travel.startsWith("一部支給");
}

/** 掲示板の format をイベントの format にする。 */
export function boardFormat(format: string | undefined): Event["format"] {
  if (format === "会場") return "offline";
  if (format === "オンライン") return "online";
  if (format === "併用") return "hybrid";
  return "unknown";
}

/** 掲示板の difficulty（1〜5）をイベントの difficulty にする。境目は Q36。 */
export function boardDifficulty(difficulty: number | undefined): Event["difficulty"] {
  if (difficulty === 1 || difficulty === 2) return "beginner";
  if (difficulty === 3) return "intermediate";
  if (difficulty === 4 || difficulty === 5) return "advanced";
  return "unknown";
}

/** id（slug）から、イベント ID を作る。作れなければ null。 */
export function boardEventId(slug: string): string | null {
  const lower = slug.toLowerCase();
  if (!/^[a-z0-9_-]+$/.test(lower)) return null;
  const id = `evt_board_${lower.replaceAll("-", "_")}`;
  return /^evt_[a-z0-9_]+$/.test(id) ? id : null;
}

function placeOf(item: BoardItem, format: Event["format"]): string | null {
  if (format !== "offline" && format !== "hybrid") return null;
  const parts = (item.venues ?? [])
    .map((v) => `${v.pref ?? ""}${v.city ?? ""}`.trim())
    .filter((part) => part.length > 0);
  const place = [...new Set(parts)].join("・");
  return place.length > 0 ? place : null;
}

/**
 * 掲示板の items.json を、イベントの配列にする。
 * 最上位の形が違えば例外を投げる。1 件ごとの形の違い・取らない件は、飛ばして数える。
 * 終わったかどうかは、fetchedAt の日本時間の日付で決める。
 */
export function boardToEvents(
  response: unknown,
  fetchedAt: string,
  options: { max?: number } = {},
): BoardConversion {
  const top = BoardTopSchema.parse(response);
  const today = jstDate(fetchedAt);
  const skipped: BoardSkipCounts = {
    invalid: 0,
    kind: 0,
    noUrl: 0,
    badUrl: 0,
    offTopic: 0,
    deadlinePassed: 0,
    noStart: 0,
    ended: 0,
    duplicate: 0,
  };
  const seen = new Set<string>();
  const events: Event[] = [];

  for (const raw of top.items) {
    const parsed = BoardItemSchema.safeParse(raw);
    if (!parsed.success) {
      skipped.invalid += 1;
      continue;
    }
    const item = parsed.data;
    if (!BOARD_KINDS.includes(item.kind)) {
      skipped.kind += 1;
      continue;
    }
    if (item.offTopic === true) {
      skipped.offTopic += 1;
      continue;
    }
    if (item.deadline && DATE.test(item.deadline) && item.deadline < today) {
      skipped.deadlinePassed += 1;
      continue;
    }
    if (!item.url) {
      skipped.noUrl += 1;
      continue;
    }
    // http・https だけ通す（shared/ の HttpUrlSchema。javascript: や data: の件は飛ばす）。
    if (!HttpUrlSchema.safeParse(item.url).success) {
      skipped.badUrl += 1;
      continue;
    }
    if (!item.eventStart) {
      skipped.noStart += 1;
      continue;
    }
    if (!DATE.test(item.eventStart) || (item.eventEnd !== undefined && !DATE.test(item.eventEnd))) {
      skipped.invalid += 1;
      continue;
    }
    if ((item.eventEnd ?? item.eventStart) < today) {
      skipped.ended += 1;
      continue;
    }
    const id = boardEventId(item.id);
    if (!id) {
      skipped.invalid += 1;
      continue;
    }
    const format = boardFormat(item.format);
    const travelTags = boardHasTravelSupport(item) ? [TRAVEL_SUPPORT_TAG] : [];
    const tags = [item.kind, ...(item.tags ?? []), ...travelTags]
      .map((tag) => tag.trim())
      .filter((tag, index, all) => tag.length > 0 && all.indexOf(tag) === index);
    const result = EventSchema.safeParse({
      id,
      source: "challenge_board",
      sourceEventId: item.id,
      title: item.title,
      url: item.url,
      startsAt: `${item.eventStart}T00:00:00+09:00`,
      endsAt: item.eventEnd ? `${item.eventEnd}T00:00:00+09:00` : null,
      deadline: boardDeadline(item.deadline),
      format,
      place: placeOf(item, format),
      tags,
      difficulty: boardDifficulty(item.difficulty),
      fetchedAt,
    });
    if (!result.success) {
      skipped.invalid += 1;
      continue;
    }
    if (seen.has(id)) {
      skipped.duplicate += 1;
      continue;
    }
    seen.add(id);
    events.push(result.data);
  }

  // 近い日付のものから、上限まで残す。
  events.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || (a.id < b.id ? -1 : 1));
  const max = options.max ?? MAX_BOARD_EVENTS;
  const truncated = Math.max(0, events.length - max);
  return { events: events.slice(0, max), total: top.items.length, skipped, truncated };
}
