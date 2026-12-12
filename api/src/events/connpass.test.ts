import { describe, expect, it } from "vitest";
import fixture from "../fixtures/connpass-events.json";
import { connpassToEvents, decideDifficulty } from "./connpass";

const FETCHED_AT = "2026-12-13T03:00:00+09:00";

describe("connpassToEvents", () => {
  const events = connpassToEvents(fixture, FETCHED_AT);
  const byId = (id: number) => events.find((event) => event.id === `evt_connpass_${id}`);

  it("見本は 11 件になり、ID と取得日時が付く", () => {
    expect(events).toHaveLength(11);
    expect(events[0]).toMatchObject({
      id: "evt_connpass_410001",
      source: "connpass",
      sourceEventId: "410001",
      fetchedAt: FETCHED_AT,
    });
  });

  it("むずかしさは言葉の表で決まる", () => {
    expect(byId(410001)?.difficulty).toBe("beginner");
    expect(byId(410004)?.difficulty).toBe("intermediate");
    expect(byId(410003)?.difficulty).toBe("advanced");
    expect(byId(410005)?.difficulty).toBe("unknown");
  });

  it("言葉が複数のむずかしさに分かれたら unknown", () => {
    expect(decideDifficulty("初心者から上級者まで", [], "", "")).toBe("unknown");
  });

  it("題名に決め手が無ければ説明を見る", () => {
    expect(decideDifficulty("勉強会", [], "", "初心者向けです")).toBe("beginner");
  });

  it("開き方と場所が決まる", () => {
    expect(byId(410001)).toMatchObject({ format: "online", place: null });
    expect(byId(410002)).toMatchObject({ format: "offline", place: "東京都渋谷区サンプル 1-2-3" });
    expect(byId(410003)?.format).toBe("hybrid");
    expect(byId(410003)?.place).not.toBeNull();
  });

  it("題名から技術のタグを拾う", () => {
    expect(byId(410001)?.tags).toContain("Python");
    expect(byId(410004)?.tags).toContain("機械学習");
    expect(byId(410011)?.tags).toEqual(["Go"]);
  });

  it("壊れた返事は例外になる", () => {
    expect(() => connpassToEvents({}, FETCHED_AT)).toThrow();
    expect(() => connpassToEvents({ events: [{ id: 1 }] }, FETCHED_AT)).toThrow();
    expect(() =>
      connpassToEvents({ events: [{ ...fixture.events[0], started_at: "昨日" }] }, FETCHED_AT),
    ).toThrow();
  });
});
