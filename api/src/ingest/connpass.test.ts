import { describe, expect, it } from "vitest";
import connpassFixture from "../fixtures/connpass-events.json";
import { createMemoryEventStore } from "../store/events";
import {
  CONNPASS_API_KEY_HEADER,
  CONNPASS_EVENTS_URL,
  type ConnpassFetcher,
  type ConnpassFetchLike,
  createConnpassApiFetcher,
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

describe("createConnpassApiFetcher（偽の fetch。外には出ない）", () => {
  function fakeFetch(ok = true, status = 200) {
    const seen: { url: string; method: string; headers: Record<string, string> }[] = [];
    const fetchFn: ConnpassFetchLike = async (url, init) => {
      seen.push({ url, method: init.method, headers: init.headers });
      return { ok, status, json: async () => connpassFixture };
    };
    return { seen, fetchFn };
  }

  it("本番の URL に keyword・start・count を付け、X-API-Key でキーを送る", async () => {
    const { seen, fetchFn } = fakeFetch();
    const fetcher = createConnpassApiFetcher({ apiKey: "test-key", fetch: fetchFn });
    const body = await fetcher.fetchPage({ keyword: "Python 入門", start: 1, count: 100 });
    expect(body).toBe(connpassFixture);
    expect(CONNPASS_EVENTS_URL).toBe("https://connpass.com/api/v2/events/");
    expect(seen).toHaveLength(1);
    const call = seen[0];
    expect(call?.method).toBe("GET");
    expect(call?.headers[CONNPASS_API_KEY_HEADER]).toBe("test-key");
    const url = new URL(call?.url ?? "");
    expect(`${url.origin}${url.pathname}`).toBe(CONNPASS_EVENTS_URL);
    expect(url.searchParams.get("keyword")).toBe("Python 入門");
    expect(url.searchParams.get("start")).toBe("1");
    expect(url.searchParams.get("count")).toBe("100");
  });

  it("HTTP がエラーなら、キーを含まない文で投げる", async () => {
    const { fetchFn } = fakeFetch(false, 429);
    const fetcher = createConnpassApiFetcher({ apiKey: "secret-value", fetch: fetchFn });
    const error = await fetcher
      .fetchPage({ keyword: "React", start: 1, count: 100 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(String((error as Error).message)).toContain("429");
    expect(String((error as Error).message)).not.toContain("secret-value");
  });
});
