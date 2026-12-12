import { describe, expect, it } from "vitest";
import connpassFixture from "../fixtures/connpass-events.json";
import { createMemoryEventStore } from "../store/events";
import {
  type ConnpassFetcher,
  createFixtureConnpassFetcher,
  createMemoryIngestRunLog,
  jstDay,
  MAX_REQUESTS_PER_RUN,
  REQUEST_INTERVAL_MS,
  runConnpassIngest,
} from "./connpass";

/** 呼ばれた順を記録する。fetch と sleep を 1 本の列に並べる。 */
function setup(options: { start?: string; pages?: unknown[]; keywords?: string[] } = {}) {
  const calls: string[] = [];
  const sleeps: number[] = [];
  let time = new Date(options.start ?? "2026-12-12T03:00:00Z");
  let fetchCount = 0;
  const fetcher: ConnpassFetcher = {
    async fetchPage(query) {
      calls.push(`fetch:${query.keyword}`);
      const page = options.pages?.[fetchCount];
      fetchCount += 1;
      return page === undefined ? connpassFixture : page;
    },
  };
  const store = createMemoryEventStore();
  const runLog = createMemoryIngestRunLog();
  const deps = {
    fetcher,
    store,
    runLog,
    now: () => time,
    sleep: async (ms: number) => {
      calls.push(`sleep:${ms}`);
      sleeps.push(ms);
    },
    keywords: options.keywords ?? ["Python", "React"],
  };
  return {
    deps,
    calls,
    sleeps,
    store,
    setTime: (iso: string) => {
      time = new Date(iso);
    },
    fetchCount: () => fetchCount,
  };
}

describe("runConnpassIngest", () => {
  it("2 ページ取ると sleep(12000) がちょうど 1 回で、1 回目の前には呼ばれない", async () => {
    const s = setup();
    const result = await runConnpassIngest(s.deps);
    expect(result.status).toBe("done");
    expect(result.requests).toBe(2);
    expect(s.sleeps).toEqual([REQUEST_INTERVAL_MS]);
    expect(REQUEST_INTERVAL_MS).toBe(12_000);
    expect(s.calls).toEqual(["fetch:Python", "sleep:12000", "fetch:React"]);
  });

  it("同じ日本時間の日の 2 回目は skipped で、fetcher を呼ばない", async () => {
    const s = setup();
    await runConnpassIngest(s.deps);
    const before = s.fetchCount();
    s.setTime("2026-12-12T14:59:59Z");
    const second = await runConnpassIngest(s.deps);
    expect(second).toEqual({ status: "skipped", requests: 0, saved: 0, failed: 0 });
    expect(s.fetchCount()).toBe(before);
  });

  it("日本時間で日付が変わる（UTC 15:00）とまた走る", async () => {
    const s = setup({ start: "2026-12-12T14:59:59Z" });
    expect((await runConnpassIngest(s.deps)).status).toBe("done");
    s.setTime("2026-12-12T15:00:00Z");
    expect(jstDay(new Date("2026-12-12T14:59:59Z"))).toBe("2026-12-12");
    expect(jstDay(new Date("2026-12-12T15:00:00Z"))).toBe("2026-12-13");
    const next = await runConnpassIngest(s.deps);
    expect(next.status).toBe("done");
    expect(next.requests).toBe(2);
  });

  it("壊れたページは failed に数えて、ほかは保存される", async () => {
    const s = setup({ pages: [{ events: "壊れている" }, connpassFixture] });
    const result = await runConnpassIngest(s.deps);
    expect(result.failed).toBe(1);
    expect(result.requests).toBe(2);
    expect(result.saved).toBe(connpassFixture.events.length);
    expect(await s.store.listEvents()).toHaveLength(connpassFixture.events.length);
  });

  it("上限の回数を超えて取らない", async () => {
    const keywords = ["a", "b", "c", "d", "e", "f", "g"];
    const s = setup({ keywords });
    const result = await runConnpassIngest(s.deps);
    expect(result.requests).toBe(MAX_REQUESTS_PER_RUN);
    expect(s.fetchCount()).toBe(MAX_REQUESTS_PER_RUN);
    expect(s.sleeps).toHaveLength(MAX_REQUESTS_PER_RUN - 1);
  });

  it("保存した件数が EventStore と合う", async () => {
    const s = setup();
    const result = await runConnpassIngest({ ...s.deps, fetcher: createFixtureConnpassFetcher() });
    const stored = await s.store.listEvents();
    // 2 ページとも同じ見本なので、重なりは上書きされて 1 ページ分だけ残る。
    expect(stored).toHaveLength(connpassFixture.events.length);
    expect(result.saved).toBe(connpassFixture.events.length * 2);
  });
});
