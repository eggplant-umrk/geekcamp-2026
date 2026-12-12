import { type Event, EventSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import { connpassToEvents } from "../events/connpass";
import connpassFixture from "../fixtures/connpass-events.json";
import { createMemoryEventStore } from "./events";

const FETCHED_AT = "2026-12-13T03:00:00+09:00";
const events = connpassToEvents(connpassFixture, FETCHED_AT).map((event) =>
  EventSchema.parse(event),
);

function first(): Event {
  const event = events[0];
  if (!event) throw new Error("見本のイベントが無い");
  return event;
}

describe("createMemoryEventStore", () => {
  it("最初は空で、入れた件数を返す", async () => {
    const store = createMemoryEventStore();
    expect(await store.listEvents()).toEqual([]);
    expect(await store.upsertEvents(events)).toBe(events.length);
    expect(await store.listEvents()).toHaveLength(events.length);
  });

  it("同じ source と sourceEventId は上書きし、増えない", async () => {
    const store = createMemoryEventStore();
    await store.upsertEvents(events);
    const updated: Event = {
      ...first(),
      title: "題名を変えた",
      fetchedAt: "2026-12-14T03:00:00+09:00",
    };
    expect(await store.upsertEvents([updated])).toBe(1);
    const listed = await store.listEvents();
    expect(listed).toHaveLength(events.length);
    expect(listed.find((event) => event.id === updated.id)).toEqual(updated);
  });

  it("渡した中に同じものが重なっていたら、あとのものを使って 1 件と数える", async () => {
    const store = createMemoryEventStore();
    const later: Event = { ...first(), title: "あと" };
    expect(await store.upsertEvents([first(), later])).toBe(1);
    expect(await store.listEvents()).toEqual([later]);
  });

  it("開始が早い順に返す", async () => {
    const store = createMemoryEventStore();
    await store.upsertEvents([...events].reverse());
    const times = (await store.listEvents()).map((event) => Date.parse(event.startsAt));
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});
