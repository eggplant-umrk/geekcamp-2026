import type { Event } from "@next-commit/shared";

// 住んでいる地方と、イベントの会場の地方。県と地方の対応はコードで持つ（AI には決めさせない）。

/** 質問「住んでいるのはどの地方ですか」の地方（「答えない」を除く）。 */
export const REGIONS = [
  "北海道",
  "東北",
  "関東",
  "中部",
  "近畿",
  "中国",
  "四国",
  "九州沖縄",
] as const;
export type Region = (typeof REGIONS)[number];

/** 質問の ID と、答えないときの選択肢。 */
export const HOME_REGION_QUESTION_ID = "q_home_region";
export const NO_REGION_ANSWER = "答えない";

/** 掲示板などで付ける、交通費か宿泊が出るイベントのタグ。 */
export const TRAVEL_SUPPORT_TAG = "交通費支給";

const PREFS_BY_REGION: Record<Region, readonly string[]> = {
  北海道: ["北海道"],
  東北: ["青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県"],
  関東: ["茨城県", "栃木県", "群馬県", "埼玉県", "千葉県", "東京都", "神奈川県"],
  中部: ["新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県", "岐阜県", "静岡県", "愛知県"],
  近畿: ["三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県"],
  中国: ["鳥取県", "島根県", "岡山県", "広島県", "山口県"],
  四国: ["徳島県", "香川県", "愛媛県", "高知県"],
  九州沖縄: ["福岡県", "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県"],
};

/** 県の名前 → 地方。 */
export const REGION_BY_PREF: ReadonlyMap<string, Region> = new Map(
  REGIONS.flatMap((region) => PREFS_BY_REGION[region].map((pref) => [pref, region] as const)),
);

/** 答えの文を地方にする。「答えない」・知らない文は null。 */
export function toRegion(answerText: string | undefined): Region | null {
  return (REGIONS as readonly string[]).includes(answerText ?? "") ? (answerText as Region) : null;
}

/**
 * 場所の文（例：「東京都千代田区・愛知県名古屋市」）に出てくる県の地方。
 * 場所は掲示板の取り込みが「県＋市」をつないで作る。県の名前で始まる部分だけを見る。
 */
export function regionsOfPlace(place: string | null): Region[] {
  if (!place) return [];
  const found = new Set<Region>();
  for (const part of place.split("・")) {
    for (const [pref, region] of REGION_BY_PREF) {
      if (part.trim().startsWith(pref)) found.add(region);
    }
  }
  return REGIONS.filter((region) => found.has(region));
}

/** 交通費か宿泊が出るイベントか（タグで持つ。db の列は増やさない）。 */
export function hasTravelSupport(event: Event): boolean {
  return event.tags.includes(TRAVEL_SUPPORT_TAG);
}

/**
 * 住んでいる地方から見た、イベントの並べ方の段（小さいほど上）。
 * - 0：会場が同じ地方にある／違う地方でも交通費が出る
 * - 1：オンライン・併用・場所が分からない（どの地方の人にも出す）
 * - 2：会場が違う地方だけにあり、交通費が出ない（外さずに下に回す）
 * 地方を答えていないときは、全部 0（今までの並びのまま）。
 */
export function regionRank(event: Event, home: Region | null): number {
  if (home === null) return 0;
  if (event.format === "online" || event.format === "hybrid") return 1;
  const regions = regionsOfPlace(event.place);
  if (regions.length === 0) return 1;
  if (regions.includes(home) || hasTravelSupport(event)) return 0;
  return 2;
}
