import { describe, expect, it } from "vitest";
import boardFixture from "../fixtures/challenge-board-items.json";
import { createMemoryEventStore } from "../store/events";
import {
  BOARD_TIMEOUT_MS,
  type BoardFetcher,
  type BoardFetchLike,
  createBoardFetcher,
  DEFAULT_BOARD_URL,
  runBoardIngest,
} from "./challenge-board";
import { createMemoryIngestRunLog } from "./connpass";

const NOW = () => new Date("2026-12-15T20:00:00Z"); // 日本時間の 12/16 5:00

function setup(response: unknown = boardFixture) {
  let fetchCount = 0;
  const fetcher: BoardFetcher = {
    async fetchItems() {
      fetchCount += 1;
      return response;
    },
  };
  const store = createMemoryEventStore();
  const runLog = createMemoryIngestRunLog();
  return { fetcher, store, runLog, count: () => fetchCount };
}

describe("runBoardIngest", () => {
  it("1 回だけ取って保存し、前回の実行日を記録する", async () => {
    const { fetcher, store, runLog, count } = setup();
    const result = await runBoardIngest({ fetcher, store, runLog, now: NOW });
    expect(result).toMatchObject({ status: "done", requests: 1, saved: 7, failed: 0, total: 19 });
    expect(count()).toBe(1);
    const saved = await store.listEvents();
    expect(saved).toHaveLength(7);
    expect(new Set(saved.map((event) => event.source))).toEqual(new Set(["challenge_board"]));
    expect(await runLog.getLastRunDay()).toBe("2026-12-16");
  });

  it("同じ日にもう走っていたら、取らずに skipped", async () => {
    const { fetcher, store, runLog, count } = setup();
    await runBoardIngest({ fetcher, store, runLog, now: NOW });
    const again = await runBoardIngest({ fetcher, store, runLog, now: NOW });
    expect(again.status).toBe("skipped");
    expect(count()).toBe(1);
  });

  it("もう一度走らせても、同じ件は上書きで増えない", async () => {
    const { fetcher, store } = setup();
    await runBoardIngest({ fetcher, store, runLog: createMemoryIngestRunLog(), now: NOW });
    await runBoardIngest({ fetcher, store, runLog: createMemoryIngestRunLog(), now: NOW });
    expect(await store.listEvents()).toHaveLength(7);
  });

  it("上限を超える件数は保存しない", async () => {
    const { fetcher, store, runLog } = setup();
    const result = await runBoardIngest({ fetcher, store, runLog, now: NOW, max: 4 });
    expect(result.saved).toBe(4);
    expect(result.truncated).toBe(3);
    expect(await store.listEvents()).toHaveLength(4);
  });

  it("最上位の形が違えば投げ、DB を変えず、実行日も記録しない", async () => {
    const { fetcher, store, runLog } = setup({ version: 1, items: "x" });
    await expect(runBoardIngest({ fetcher, store, runLog, now: NOW })).rejects.toThrow();
    expect(await store.listEvents()).toHaveLength(0);
    expect(await runLog.getLastRunDay()).toBeNull();
  });

  it("形の合わない件だけ飛ばして、failed に数える", async () => {
    const good = boardFixture.items[0];
    const { fetcher, store, runLog } = setup({ version: 1, items: [good, 5, { id: 1 }] });
    const result = await runBoardIngest({ fetcher, store, runLog, now: NOW });
    expect(result).toMatchObject({ saved: 1, failed: 2 });
  });
});

describe("createBoardFetcher", () => {
  const okResponse = (text: string) => ({ ok: true, status: 200, text: async () => text });

  it("既定の URL を GET で 1 回呼び、JSON を返す", async () => {
    const calls: string[] = [];
    const fetch: BoardFetchLike = async (url, init) => {
      calls.push(`${init.method} ${url}`);
      return okResponse('{"version":1,"items":[]}');
    };
    const body = await createBoardFetcher({ fetch }).fetchItems();
    expect(body).toEqual({ version: 1, items: [] });
    expect(calls).toEqual([`GET ${DEFAULT_BOARD_URL}`]);
    expect(DEFAULT_BOARD_URL).toBe("https://challenge-board-friends.vercel.app/items.json");
  });

  it("URL を差し替えられる。空の URL は既定に戻る", async () => {
    const calls: string[] = [];
    const fetch: BoardFetchLike = async (url) => {
      calls.push(url);
      return okResponse("{}");
    };
    await createBoardFetcher({ fetch, url: "https://example.test/a.json" }).fetchItems();
    await createBoardFetcher({ fetch, url: "  " }).fetchItems();
    expect(calls).toEqual(["https://example.test/a.json", DEFAULT_BOARD_URL]);
  });

  it("HTTP エラー・JSON でない・大きすぎる・接続できないは、分かる理由で投げる", async () => {
    const make = (fetch: BoardFetchLike, maxChars?: number) =>
      createBoardFetcher({ fetch, ...(maxChars ? { maxChars } : {}) }).fetchItems();
    await expect(
      make(async () => ({ ok: false, status: 503, text: async () => "" })),
    ).rejects.toThrow(/HTTP 503/);
    await expect(make(async () => okResponse("<html>"))).rejects.toThrow(/JSON ではありません/);
    await expect(make(async () => okResponse("x".repeat(11)), 10)).rejects.toThrow(/大きすぎ/);
    await expect(
      make(async () => {
        throw new Error("secret");
      }),
    ).rejects.toThrow(/接続できません/);
  });

  it("時間切れ：signal が abort されたら投げる", async () => {
    expect(BOARD_TIMEOUT_MS).toBe(10_000);
    const fetch: BoardFetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        (init.signal as { addEventListener(n: string, cb: () => void): void }).addEventListener(
          "abort",
          () => reject(new Error("aborted")),
        );
      });
    await expect(createBoardFetcher({ fetch, timeoutMs: 5 }).fetchItems()).rejects.toThrow(
      /接続できません/,
    );
  });
});
