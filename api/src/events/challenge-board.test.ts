import { EventSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import boardFixture from "../fixtures/challenge-board-items.json";
import {
  BOARD_KINDS,
  boardDifficulty,
  boardEventId,
  boardFormat,
  boardHasTravelSupport,
  boardToEvents,
  MAX_BOARD_EVENTS,
} from "./challenge-board";

// 今日（日本時間）は 2026-12-16。
const FETCHED_AT = "2026-12-15T15:00:00.000Z";

type Item = Record<string, unknown>;
const items = boardFixture.items as Item[];
const itemOf = (id: string): Item => {
  const found = items.find((item) => item.id === id);
  if (!found) throw new Error(`fixture に ${id} が無い`);
  return found;
};
// 締切と分野外の印を外した版。kind・終了・対応表だけを見るテストに使う。
const stripped = {
  ...boardFixture,
  items: items.map(({ deadline: _d, offTopic: _o, ...rest }) => rest),
};
const wrap = (list: unknown[]) => ({ version: 1, items: list });

describe("boardToEvents（fixture。締切と分野外は外した版）", () => {
  const result = boardToEvents(stripped, FETCHED_AT);
  const byId = new Map(result.events.map((event) => [event.sourceEventId, event]));

  it("取る kind・url と eventStart がある・まだ終わっていない件だけが Event になる", () => {
    expect(result.total).toBe(19);
    expect(result.events).toHaveLength(10);
    expect(result.skipped).toEqual({
      invalid: 0,
      kind: 4, // インターン・ビジコン・学術・プログラム・その他
      noUrl: 0,
      badUrl: 0,
      offTopic: 0,
      deadlinePassed: 0,
      noStart: 2, // 項目なし・空の文字
      ended: 3,
      duplicate: 0,
    });
    for (const event of result.events) expect(EventSchema.safeParse(event).success).toBe(true);
  });

  it("取らない kind は入らない", () => {
    expect(BOARD_KINDS).toEqual(["ハッカソン", "コンテスト", "技術イベント"]);
    for (const id of ["aiming-winter", "abs-business-open-2027", "academic-salon-2"]) {
      expect(byId.has(id)).toBe(false);
    }
  });

  it("終わった件・eventStart が無い件は入らない。eventEnd が今日以降の件は入る", () => {
    expect(byId.has("fabcafe-undokai-tech-2026")).toBe(false); // 12/6 に終わった
    expect(byId.has("wild-hackathon-tokyo")).toBe(false); // 終了日なしで 12/13 開始
    expect(byId.has("aihack-tokyo-2026-3")).toBe(false);
    expect(byId.has("apple-swift-student-challenge-2027")).toBe(false);
    expect([...byId.keys()].some((id) => id.startsWith("gikucamp-vol9"))).toBe(false);
    expect(byId.has("kotonara-tech-hackathon-2026")).toBe(true); // 11/15〜12/19
    expect(byId.has("ccs-sirius-hackathon-1")).toBe(true); // 12/16〜12/18
  });

  it("1 件の中身：id・取得元・時刻・場所・タグ・むずかしさ・fetchedAt", () => {
    expect(byId.get("aichi-undokai-hackathon-2027")).toEqual({
      id: "evt_board_aichi_undokai_hackathon_2027",
      source: "challenge_board",
      sourceEventId: "aichi-undokai-hackathon-2027",
      title: expect.any(String),
      url: expect.stringMatching(/^https?:\/\//),
      startsAt: "2027-01-09T00:00:00+09:00",
      endsAt: "2027-01-10T00:00:00+09:00",
      deadline: null,
      format: "offline",
      place: expect.any(String),
      tags: ["ハッカソン"],
      difficulty: "beginner",
      fetchedAt: FETCHED_AT,
    });
  });

  it("format・difficulty・place・tags・endsAt の対応", () => {
    const smalruby = byId.get("smalruby-koshien-2026");
    expect(smalruby?.format).toBe("online");
    expect(smalruby?.place).toBeNull(); // オンラインは場所なし
    expect(smalruby?.tags).toEqual(["コンテスト"]); // tags が null でも落ちない
    expect(byId.get("asia-student-app-challenge")?.format).toBe("hybrid");
    expect(byId.get("asia-student-app-challenge")?.place).not.toBeNull();
    expect(byId.get("asia-student-app-challenge")?.tags).toEqual(["コンテスト", "学生限定"]);
    expect(byId.get("hack-sonic-6-2027")?.difficulty).toBe("intermediate");
    expect(byId.get("web-speed-hackathon-2027")?.difficulty).toBe("advanced");
    expect(byId.get("nhk-gakusei-robocon-2027")?.difficulty).toBe("advanced");
    expect(byId.get("craftstadium-crasta-night-003")?.difficulty).toBe("beginner");
    // 会場が複数なら「・」でつなぐ
    expect(byId.get("recerqa-ai-agent-2027")?.place).toContain("・");
  });
});

describe("入れない件（掲示板の印・締切・url）", () => {
  const base = {
    ...itemOf("aichi-undokai-hackathon-2027"),
    deadline: undefined,
    offTopic: undefined,
  };

  it("実際の fixture（締切つき）では、分野外 1 件・締切が過ぎた 5 件を飛ばして 7 件になる", () => {
    const result = boardToEvents(boardFixture, FETCHED_AT);
    expect(result.events).toHaveLength(7);
    expect(result.skipped).toMatchObject({ offTopic: 1, deadlinePassed: 5, noStart: 2, kind: 4 });
    const ids = result.events.map((event) => event.sourceEventId);
    expect(ids).not.toContain("wild-hackathon-tokyo"); // offTopic
    expect(ids).not.toContain("ccs-sirius-hackathon-1"); // 締切が過ぎた
  });

  it("offTopic が true の件は入れない（false・無いは入れる）", () => {
    const result = boardToEvents(
      wrap([
        { ...base, id: "off", offTopic: true },
        { ...base, id: "on", offTopic: false },
        { ...base, id: "none" },
      ]),
      FETCHED_AT,
    );
    expect(result.events.map((e) => e.sourceEventId)).toEqual(["none", "on"]);
    expect(result.skipped.offTopic).toBe(1);
  });

  it("締切が今日（日本時間）より前の件は入れない。今日の締切・締切なしは入れる", () => {
    const result = boardToEvents(
      wrap([
        { ...base, id: "past", deadline: "2026-12-15" },
        { ...base, id: "today", deadline: "2026-12-16" },
        { ...base, id: "future", deadline: "2027-01-01" },
        { ...base, id: "none" },
        { ...base, id: "empty", deadline: "" },
      ]),
      FETCHED_AT,
    );
    expect(result.events.map((e) => e.sourceEventId).sort()).toEqual([
      "empty",
      "future",
      "none",
      "today",
    ]);
    expect(result.skipped.deadlinePassed).toBe(1);
  });

  it("締切を Event の deadline に入れる（日付だけなので日本時間の 0 時）。無い・形が違う・暦に無い日のときは null で、イベントは残す", () => {
    const result = boardToEvents(
      wrap([
        { ...base, id: "future", deadline: "2027-01-01" },
        { ...base, id: "none" },
        { ...base, id: "empty", deadline: "" },
        { ...base, id: "odd", deadline: "1/5" },
        { ...base, id: "feb30", deadline: "2027-02-30" },
        { ...base, id: "month13", deadline: "2027-13-01" },
      ]),
      FETCHED_AT,
    );
    const byId = Object.fromEntries(result.events.map((e) => [e.sourceEventId, e.deadline]));
    expect(byId).toEqual({
      future: "2027-01-01T00:00:00+09:00",
      none: null,
      empty: null,
      odd: null,
      feb30: null,
      month13: null,
    });
  });

  it("url は http と https だけ。javascript: や data: の件は、その件だけ飛ばす", () => {
    const result = boardToEvents(
      wrap([
        { ...base, id: "js", url: "javascript:alert(1)" },
        { ...base, id: "data", url: "data:text/html,x" },
        { ...base, id: "ftp", url: "ftp://example.com/" },
        { ...base, id: "ok", url: "https://example.com/a" },
        { ...base, id: "plain", url: "http://example.com/a" },
      ]),
      FETCHED_AT,
    );
    expect(result.events.map((e) => e.sourceEventId).sort()).toEqual(["ok", "plain"]);
    expect(result.skipped.badUrl).toBe(3);
    expect(result.skipped.invalid).toBe(0);
  });
});

describe("対応表", () => {
  it("format", () => {
    expect(boardFormat("会場")).toBe("offline");
    expect(boardFormat("オンライン")).toBe("online");
    expect(boardFormat("併用")).toBe("hybrid");
    expect(boardFormat("不明")).toBe("unknown");
    expect(boardFormat(undefined)).toBe("unknown");
  });

  it("difficulty（1〜2 は beginner、3 は intermediate、4〜5 は advanced）", () => {
    expect([1, 2, 3, 4, 5].map(boardDifficulty)).toEqual([
      "beginner",
      "beginner",
      "intermediate",
      "advanced",
      "advanced",
    ]);
    expect(boardDifficulty(0)).toBe("unknown");
    expect(boardDifficulty(6)).toBe("unknown");
    expect(boardDifficulty(undefined)).toBe("unknown");
  });

  it("イベント ID は evt_board_ + 小文字の英数字と _。合わない slug は null", () => {
    expect(boardEventId("Aichi-Startup-Battle")).toBe("evt_board_aichi_startup_battle");
    expect(boardEventId("a_b-2")).toBe("evt_board_a_b_2");
    expect(boardEventId("日本語")).toBeNull();
    expect(boardEventId("a b")).toBeNull();
    expect(boardEventId("")).toBeNull();
  });
});

describe("飛ばす件・失敗", () => {
  it("url が無い・空の件は飛ばす", () => {
    const noUrl = { ...itemOf("aichi-undokai-hackathon-2027"), url: undefined };
    const emptyUrl = { ...itemOf("hack-sonic-6-2027"), url: "" };
    const result = boardToEvents(wrap([noUrl, emptyUrl]), FETCHED_AT);
    expect(result.events).toHaveLength(0);
    expect(result.skipped.noUrl).toBe(2);
  });

  it("形の合わない件だけ飛ばして数え、ほかは取る", () => {
    const good = itemOf("aichi-undokai-hackathon-2027");
    const result = boardToEvents(
      wrap([
        good,
        "文字列",
        null,
        { ...good, id: "bad-title", title: 5 },
        { ...good, id: "bad-date", eventStart: "2027/01/09" },
        { ...good, id: "日本語の id" },
        { ...good, id: "bad-id!" },
      ]),
      FETCHED_AT,
    );
    expect(result.events.map((event) => event.sourceEventId)).toEqual([
      "aichi-undokai-hackathon-2027",
    ]);
    expect(result.skipped.invalid).toBe(6);
  });

  it("ID が重なる件は、あとのものを飛ばす", () => {
    const a = { ...itemOf("hack-sonic-6-2027"), id: "x-y" };
    const b = { ...a, id: "x_y" };
    const result = boardToEvents(wrap([a, b]), FETCHED_AT);
    expect(result.events).toHaveLength(1);
    expect(result.skipped.duplicate).toBe(1);
  });

  it("最上位の形が違えば投げる", () => {
    expect(() => boardToEvents(null, FETCHED_AT)).toThrow();
    expect(() => boardToEvents([], FETCHED_AT)).toThrow();
    expect(() => boardToEvents({ version: 1 }, FETCHED_AT)).toThrow();
    expect(() => boardToEvents({ version: 1, items: {} }, FETCHED_AT)).toThrow();
    expect(() => boardToEvents({ version: 2, items: [] }, FETCHED_AT)).toThrow();
  });
});

describe("件数の上限", () => {
  it("上限を超えたら、開始が近いものから残す", () => {
    const base = itemOf("aichi-undokai-hackathon-2027");
    const many = Array.from({ length: MAX_BOARD_EVENTS + 5 }, (_, index) => {
      const day = String((index % 28) + 1).padStart(2, "0");
      return { ...base, id: `many-${index}`, eventStart: `2027-02-${day}`, eventEnd: undefined };
    });
    const result = boardToEvents(wrap(many), FETCHED_AT);
    expect(result.events).toHaveLength(MAX_BOARD_EVENTS);
    expect(result.truncated).toBe(5);
    const starts = result.events.map((event) => event.startsAt);
    expect(starts).toEqual([...starts].sort());
  });

  it("max を渡せる", () => {
    const result = boardToEvents(stripped, FETCHED_AT, { max: 3 });
    expect(result.events).toHaveLength(3);
    expect(result.truncated).toBe(7);
  });
});

describe("交通費支給のタグ（2026/12/19）", () => {
  it("特典に交通費か宿泊があるか、交通費の説明が「支給」「一部支給」で始まれば、交通費支給にする", () => {
    expect(boardHasTravelSupport({ perks: ["交通費支給"] })).toBe(true);
    expect(boardHasTravelSupport({ perks: ["宿泊支給"] })).toBe(true);
    expect(boardHasTravelSupport({ perks: ["交通費・宿泊費サポート（遠方）"] })).toBe(true);
    expect(boardHasTravelSupport({ travel: "支給：交通費 上限21,000円" })).toBe(true);
    expect(boardHasTravelSupport({ travel: "一部支給：交通費（上限1万円）" })).toBe(true);
  });

  it("支給が無い・書いていない・オンラインで要らないものは付けない", () => {
    expect(boardHasTravelSupport({ travel: "公式に記載なし" })).toBe(false);
    expect(boardHasTravelSupport({ travel: "不要（オンライン）" })).toBe(false);
    expect(boardHasTravelSupport({ travel: "なし（公式に明記）：交通費・宿泊費は自己負担" })).toBe(
      false,
    );
    expect(boardHasTravelSupport({ perks: ["時給あり", "選考優遇", 3] })).toBe(false);
    expect(boardHasTravelSupport({ travel: null, perks: null })).toBe(false);
    expect(boardHasTravelSupport({})).toBe(false);
  });

  it("取り込みで、交通費が出る件のタグに「交通費支給」を足す。出ない件には足さない。形の違う特典でも件は落とさない", () => {
    const base = {
      kind: "ハッカソン",
      url: "https://example.com/x",
      eventStart: "2027-01-20",
      format: "会場",
      venues: [{ pref: "福岡県", city: "福岡市" }],
    };
    const { events } = boardToEvents(
      wrap([
        {
          ...base,
          id: "with-travel",
          title: "支給あり",
          travel: "支給：交通費支給",
          perks: [1, null],
        },
        {
          ...base,
          id: "no-travel",
          title: "支給なし",
          travel: "公式に記載なし",
          perks: ["時給あり"],
        },
      ]),
      FETCHED_AT,
    );
    const byId = new Map(events.map((event) => [event.sourceEventId, event]));
    expect(byId.get("with-travel")?.tags).toEqual(["ハッカソン", "交通費支給"]);
    expect(byId.get("no-travel")?.tags).toEqual(["ハッカソン"]);
    expect(byId.get("with-travel")?.place).toBe("福岡県福岡市");
  });
});
