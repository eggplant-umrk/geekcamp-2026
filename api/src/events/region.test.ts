import type { Event } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import { pickEventCandidates } from "./pick";
import { REGION_BY_PREF, regionRank, regionsOfPlace, toRegion } from "./region";

const event = (id: string, overrides: Partial<Event>): Event => ({
  id: `evt_board_${id}`,
  source: "challenge_board",
  sourceEventId: id,
  title: `イベント ${id}`,
  url: `https://example.com/${id}`,
  startsAt: "2027-01-20T00:00:00+09:00",
  endsAt: null,
  format: "offline",
  place: null,
  tags: [],
  difficulty: "beginner",
  fetchedAt: "2026-12-19T05:00:00+09:00",
  ...overrides,
});

describe("県と地方", () => {
  it("47 の都道府県が、どれか 1 つの地方に入っている", () => {
    expect(REGION_BY_PREF.size).toBe(47);
    expect(REGION_BY_PREF.get("東京都")).toBe("関東");
    expect(REGION_BY_PREF.get("愛知県")).toBe("中部");
    expect(REGION_BY_PREF.get("三重県")).toBe("近畿");
    expect(REGION_BY_PREF.get("沖縄県")).toBe("九州沖縄");
  });

  it("場所の文から地方を出す（県＋市を・でつないだ形）", () => {
    expect(regionsOfPlace("東京都千代田区・愛知県名古屋市")).toEqual(["関東", "中部"]);
    expect(regionsOfPlace("福岡県福岡市")).toEqual(["九州沖縄"]);
    expect(regionsOfPlace("京都府京都市・京都府宇治市")).toEqual(["近畿"]);
    expect(regionsOfPlace(null)).toEqual([]);
    expect(regionsOfPlace("どこか")).toEqual([]);
  });

  it("答えの文を地方にする。「答えない」と知らない文は null", () => {
    expect(toRegion("関東")).toBe("関東");
    expect(toRegion("答えない")).toBeNull();
    expect(toRegion(undefined)).toBeNull();
    expect(toRegion("東京")).toBeNull();
  });

  it("段：同じ地方と交通費ありは 0、オンラインと場所不明は 1、違う地方で交通費なしは 2。地方なしは全部 0", () => {
    const tokyo = event("tokyo", { place: "東京都渋谷区" });
    const fukuokaTravel = event("fk", {
      place: "福岡県福岡市",
      tags: ["ハッカソン", "交通費支給"],
    });
    const online = event("on", { format: "online" });
    const hybrid = event("hy", { format: "hybrid", place: "大阪府大阪市" });
    const unknownPlace = event("un", { place: null });
    expect(regionRank(tokyo, "関東")).toBe(0);
    expect(regionRank(fukuokaTravel, "関東")).toBe(0);
    expect(regionRank(online, "関東")).toBe(1);
    expect(regionRank(hybrid, "関東")).toBe(1);
    expect(regionRank(unknownPlace, "関東")).toBe(1);
    expect(regionRank(tokyo, "九州沖縄")).toBe(2);
    expect(regionRank(tokyo, null)).toBe(0);
  });
});

describe("住んでいる地方で、おすすめの並びが変わる", () => {
  // どれも興味の点は同じ（興味なし）。始まりは東京がいちばん早い。
  const list: Event[] = [
    event("tokyo", { place: "東京都渋谷区", startsAt: "2027-01-10T00:00:00+09:00" }),
    event("online", { format: "online", place: null, startsAt: "2027-01-11T00:00:00+09:00" }),
    event("fukuoka", { place: "福岡県福岡市", startsAt: "2027-01-12T00:00:00+09:00" }),
    event("osaka_travel", {
      place: "大阪府大阪市",
      tags: ["ハッカソン", "交通費支給"],
      startsAt: "2027-01-13T00:00:00+09:00",
    }),
  ];
  const ids = (homeRegion: Parameters<typeof regionRank>[1]) =>
    pickEventCandidates(list, {
      level: 1,
      interests: [],
      now: "2026-12-19T12:00:00+09:00",
      homeRegion,
    }).map((picked) => picked.sourceEventId);

  it("関東の人：東京と交通費の出る大阪が先、次にオンライン。福岡は下に回る", () => {
    expect(ids("関東")).toEqual(["tokyo", "osaka_travel", "online"]);
  });

  it("九州沖縄の人：福岡と交通費の出る大阪が先、次にオンライン。東京は下に回る", () => {
    expect(ids("九州沖縄")).toEqual(["fukuoka", "osaka_travel", "online"]);
  });

  it("答えない人：今までどおり始まりの早い順", () => {
    expect(ids(null)).toEqual(["tokyo", "online", "fukuoka"]);
  });

  it("違う地方で交通費が出ない件も、外さずに残る（候補が足りないとき）", () => {
    const onlyFar = [event("tokyo", { place: "東京都渋谷区" })];
    expect(
      pickEventCandidates(onlyFar, {
        level: 1,
        interests: [],
        now: "2026-12-19T12:00:00+09:00",
        homeRegion: "四国",
      }).map((picked) => picked.sourceEventId),
    ).toEqual(["tokyo"]);
  });

  it("興味に合う数は、地方より先に見る", () => {
    const withInterest = [
      event("tokyo", { place: "東京都渋谷区" }),
      event("fukuoka_ai", { place: "福岡県福岡市", tags: ["AI"] }),
    ];
    expect(
      pickEventCandidates(withInterest, {
        level: 1,
        interests: ["AI"],
        now: "2026-12-19T12:00:00+09:00",
        homeRegion: "関東",
      })[0]?.sourceEventId,
    ).toBe("fukuoka_ai");
  });
});
