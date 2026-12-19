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

describe("興味の語の合い方", () => {
  const event = (id: string, title: string, tags: string[]): Event => ({
    id: `evt_challenge_board_${id}`,
    source: "challenge_board",
    sourceEventId: id,
    title,
    url: `https://example.com/${id}`,
    startsAt: "2027-01-10T10:00:00+09:00",
    endsAt: null,
    format: "unknown",
    place: null,
    tags,
    difficulty: "unknown",
    fetchedAt: "2026-12-18T05:00:00+09:00",
  });
  const top = (list: Event[], interests: string[]) =>
    pickEventCandidates(list, { level: 1, interests, now: "2026-12-18T12:00:00+09:00" })[0]
      ?.sourceEventId;

  it("「人と作るハッカソン」は、タグ「ハッカソン」の件に当たる", () => {
    const list = [event("a", "学生向けの交流会", []), event("b", "冬の開発合宿", ["ハッカソン"])];
    expect(top(list, ["人と作るハッカソン"])).toBe("b");
  });

  it("「アプリ・スマホ」は、題名の「アプリ」「モバイル」に当たる", () => {
    const list = [event("a", "学生向けの交流会", []), event("b", "モバイル開発の入門", [])];
    expect(top(list, ["アプリ・スマホ"])).toBe("b");
  });

  it("「AI」は rails・main に当たらず、「生成AI」「AI 開発」には当たる", () => {
    const rails = [event("a", "Rails main ブランチ読書会", []), event("b", "学生交流会", [])];
    // どちらにも当たらないので、始まりが同じなら ID の順（a）
    expect(
      pickEventCandidates(rails, {
        level: 1,
        interests: ["AI"],
        now: "2026-12-18T12:00:00+09:00",
      }).map((e) => e.sourceEventId),
    ).toEqual(["a", "b"]);
    const list = [event("a", "Rails main ブランチ読書会", []), event("b", "生成AI ハッカソン", [])];
    expect(top(list, ["AI"])).toBe("b");
    const spaced = [event("a", "Rails 勉強会", []), event("b", "AI 開発もくもく会", [])];
    expect(top(spaced, ["AI"])).toBe("b");
  });

  it("全角の英字や大文字・小文字の違いは吸収する", () => {
    const list = [event("a", "学生交流会", []), event("b", "ＷＥＢ制作の勉強会", [])];
    expect(top(list, ["Web"])).toBe("b");
  });

  it("表に無い自由な語は、今までどおり部分一致で当たる", () => {
    const list = [event("a", "学生交流会", []), event("b", "はじめての機械学習", [])];
    expect(top(list, ["機械学習"])).toBe("b");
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

  it("今日始まって締切の無い件は、出さない（例：12/19 開始の JAPAN BY CHOICE が 12/19 に出ていた）", () => {
    expect(pickIds([dateOnly("today", "2026-12-18", null)], "2026-12-18T00:00:00+09:00")).toEqual(
      [],
    );
    expect(
      pickIds([dateOnly("today2", "2026-12-18", "2026-12-19")], "2026-12-18T12:00:00+09:00"),
    ).toEqual([]);
  });

  it("もう始まっていて締切の無い件は、まだ開催中でも出さない", () => {
    expect(
      pickIds([dateOnly("multi", "2026-12-17", "2026-12-20")], "2026-12-18T12:00:00+09:00"),
    ).toEqual([]);
  });

  it("今日始まった件でも、締切が先にあれば残る。締切の日の終わりで落ちる", () => {
    const list: Event[] = [
      { ...dateOnly("today", "2026-12-18", "2026-12-25"), deadline: "2026-12-20T00:00:00+09:00" },
    ];
    expect(pickIds(list, "2026-12-18T12:00:00+09:00")).toEqual(["today"]);
    expect(pickIds(list, "2026-12-21T00:00:00+09:00")).toEqual([]);
  });

  it("昨日で終わった件は落ちる", () => {
    expect(
      pickIds([dateOnly("past", "2026-12-16", "2026-12-17")], "2026-12-18T12:00:00+09:00"),
    ).toEqual([]);
  });

  it("明日の件は今までどおり残る", () => {
    expect(pickIds([dateOnly("next", "2026-12-19", null)], "2026-12-18T12:00:00+09:00")).toEqual([
      "next",
    ]);
  });

  it("締切（日付だけ）が過ぎたものは、まだ開催中でも落ちる。締切の日いっぱいは残る", () => {
    const list: Event[] = [
      { ...dateOnly("open", "2026-12-01", "2027-01-31"), deadline: "2027-01-05T00:00:00+09:00" },
      { ...dateOnly("closed", "2026-12-01", "2027-01-31"), deadline: "2026-12-17T00:00:00+09:00" },
      { ...dateOnly("lastday", "2026-12-01", "2027-01-31"), deadline: "2026-12-18T00:00:00+09:00" },
      { ...dateOnly("nodeadline", "2026-12-01", "2027-01-31"), deadline: null },
    ];
    // 締切の無い「nodeadline」は、もう始まっているので出さない
    expect(pickIds(list, "2026-12-18T23:59:59+09:00").sort()).toEqual(["lastday", "open"]);
  });

  it("興味に合う数が同じなら、まだ始まっていない件を、始まっている件より先に並べる", () => {
    const list: Event[] = [
      { ...dateOnly("started", "2026-12-01", "2027-01-31"), deadline: "2027-01-26T00:00:00+09:00" },
      { ...dateOnly("today", "2026-12-18", null), deadline: "2026-12-30T00:00:00+09:00" },
      dateOnly("next", "2026-12-25", null),
    ];
    // 開始の日が今日の件は、締切が先にあれば残り、「始まっている」には数えない（画面の表示とそろえる）
    expect(pickIds(list, "2026-12-18T12:00:00+09:00")).toEqual(["today", "next", "started"]);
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
