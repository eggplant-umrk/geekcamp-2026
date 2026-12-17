import type { Event } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import fixture from "../fixtures/connpass-events.json";
import { connpassToEvents } from "./connpass";
import { pickEventCandidates } from "./pick";

const NOW = "2026-12-13T00:00:00+09:00";
const events = connpassToEvents(fixture, NOW);
const ids = (list: { id: string }[]) => list.map((event) => event.id.replace("evt_connpass_", ""));

describe("pickEventCandidates", () => {
  it("過去のイベントは入らない", () => {
    const picked = pickEventCandidates(events, { level: 5, interests: [], now: NOW });
    expect(ids(picked)).not.toContain("410007");
    for (const event of picked) expect(Date.parse(event.startsAt)).toBeGreaterThan(Date.parse(NOW));
  });

  it("レベル 2 は beginner と unknown だけ", () => {
    const picked = pickEventCandidates(events, { level: 2, interests: [], now: NOW });
    for (const event of picked) expect(["beginner", "unknown"]).toContain(event.difficulty);
    expect(ids(picked)).toEqual(["410011", "410001", "410002"]);
  });

  it("レベル 3 は intermediate も入る", () => {
    const picked = pickEventCandidates(events, {
      level: 3,
      interests: ["機械学習", "TypeScript"],
      now: NOW,
    });
    expect(ids(picked)).toEqual(["410009", "410004", "410008"]);
  });

  it("レベル 4〜5 は beginner を除く", () => {
    const picked = pickEventCandidates(events, { level: 5, interests: ["Go"], now: NOW });
    expect(picked.every((event) => event.difficulty !== "beginner")).toBe(true);
    expect(ids(picked)[0]).toBe("410003");
  });

  it("興味に合う数が多い順、同じなら始まりの早い順に並ぶ", () => {
    const picked = pickEventCandidates(events, {
      level: 3,
      interests: ["Python", "機械学習"],
      now: NOW,
    });
    expect(ids(picked)[0]).toBe("410009");
    expect(ids(picked)[1]).toBe("410001");
  });

  it("最大 3 件", () => {
    expect(pickEventCandidates(events, { level: 3, interests: [], now: NOW }).length).toBe(3);
  });

  it("興味に合うものが無くても、むずかしさの条件だけで返す", () => {
    const picked = pickEventCandidates(events, { level: 2, interests: ["Rust"], now: NOW });
    expect(picked.length).toBeGreaterThan(0);
  });

  it("むずかしさが合うものが無くても、先のイベントがあれば 1 件以上返す", () => {
    const onlyAdvanced = events.filter((event) => event.difficulty === "advanced");
    const picked = pickEventCandidates(onlyAdvanced, { level: 1, interests: [], now: NOW });
    expect(ids(picked)).toEqual(["410003"]);
  });

  it("先のイベントが 1 件も無いときだけ 0 件", () => {
    expect(
      pickEventCandidates(events, { level: 1, interests: [], now: "2030-01-01T00:00:00+09:00" }),
    ).toEqual([]);
    expect(pickEventCandidates([], { level: 1, interests: [], now: NOW })).toEqual([]);
  });

  it("元の配列を変えない", () => {
    const copy = [...events];
    pickEventCandidates(events, { level: 3, interests: ["Go"], now: NOW });
    expect(events).toEqual(copy);
  });
});

describe("日付だけのイベント（掲示板の件。開始が日本時間の 0 時）", () => {
  const dateOnly = (id: string, start: string, end: string | null): Event => ({
    id: `evt_challenge_board_${id}`,
    source: "challenge_board",
    sourceEventId: id,
    title: `イベント ${id}`,
    url: `https://example.com/${id}`,
    startsAt: `${start}T00:00:00+09:00`,
    endsAt: end ? `${end}T00:00:00+09:00` : null,
    format: "unknown",
    place: null,
    tags: [],
    difficulty: "unknown",
    fetchedAt: "2026-12-18T05:00:00+09:00",
  });
  const pickIds = (list: Event[], now: string) =>
    pickEventCandidates(list, { level: 1, interests: [], now }).map((event) => event.sourceEventId);

  it("今日開催（終わりの日なし）は、今日の昼でも残る", () => {
    expect(pickIds([dateOnly("today", "2026-12-18", null)], "2026-12-18T12:00:00+09:00")).toEqual([
      "today",
    ]);
  });

  it("昨日から今日までの件は、今日の昼でも残る", () => {
    expect(
      pickIds([dateOnly("multi", "2026-12-17", "2026-12-18")], "2026-12-18T12:00:00+09:00"),
    ).toEqual(["multi"]);
  });

  it("昨日で終わった件は落ちる", () => {
    expect(
      pickIds([dateOnly("past", "2026-12-16", "2026-12-17")], "2026-12-18T12:00:00+09:00"),
    ).toEqual([]);
  });

  it("日付の境：23:59 までは残り、翌日 0:00 で落ちる", () => {
    const list = [dateOnly("today", "2026-12-18", null)];
    expect(pickIds(list, "2026-12-18T23:59:59+09:00")).toEqual(["today"]);
    expect(pickIds(list, "2026-12-19T00:00:00+09:00")).toEqual([]);
  });

  it("明日の件は今までどおり残る", () => {
    expect(pickIds([dateOnly("next", "2026-12-19", null)], "2026-12-18T12:00:00+09:00")).toEqual([
      "next",
    ]);
  });

  it("時刻のあるイベントは、今までどおり始まりが過ぎたら落ちる", () => {
    const timed: Event = {
      ...dateOnly("timed", "2026-12-18", null),
      startsAt: "2026-12-18T10:00:00+09:00",
      endsAt: "2026-12-18T18:00:00+09:00",
    };
    expect(pickIds([timed], "2026-12-18T12:00:00+09:00")).toEqual([]);
  });
});
