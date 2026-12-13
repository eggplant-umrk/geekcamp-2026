import { describe, expect, it } from "vitest";
import qiitaFixture from "../fixtures/qiita-items.json";
import zennFixture from "../fixtures/zenn-articles.json";
import {
  ARTICLE_REQUEST_INTERVAL_MS,
  type ArticleFetcher,
  type ArticleTarget,
  createFixtureArticleFetcher,
  createMemoryArticleStore,
  createMemoryArticleTargetSource,
  MAX_ARTICLE_REQUESTS_PER_RUN,
  qiitaItemsUrl,
  runArticleIngest,
  zennArticlesUrl,
} from "./articles";
import { createMemoryIngestRunLog, jstDay } from "./connpass";

/** 呼ばれた順を記録する。fetch と sleep を 1 本の列に並べる。 */
function setup(options: { start?: string; pages?: unknown[]; targets?: ArticleTarget[] } = {}) {
  const calls: string[] = [];
  const sleeps: number[] = [];
  let time = new Date(options.start ?? "2026-12-12T03:00:00Z");
  let fetchCount = 0;
  const next = (fallback: unknown) => {
    const page = options.pages?.[fetchCount];
    fetchCount += 1;
    return page === undefined ? fallback : page;
  };
  const fetcher: ArticleFetcher = {
    async fetchZennLatest(username) {
      calls.push(`zenn:${username}`);
      return next(zennFixture);
    },
    async fetchQiitaLatest(username) {
      calls.push(`qiita:${username}`);
      return next(qiitaFixture);
    },
  };
  const store = createMemoryArticleStore();
  const deps = {
    fetcher,
    store,
    runLog: createMemoryIngestRunLog(),
    targets: createMemoryArticleTargetSource(
      options.targets ?? [{ userId: "u1", zennUsername: "zz", qiitaUsername: "qq" }],
    ),
    now: () => time,
    sleep: async (ms: number) => {
      calls.push(`sleep:${ms}`);
      sleeps.push(ms);
    },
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

const perUser = zennFixture.articles.length + qiitaFixture.length;

describe("runArticleIngest", () => {
  it("2 つ取ると sleep がちょうど 1 回で、1 回目の前には呼ばれない", async () => {
    const s = setup();
    const result = await runArticleIngest(s.deps);
    expect(result.status).toBe("done");
    expect(result.requests).toBe(2);
    expect(s.sleeps).toEqual([ARTICLE_REQUEST_INTERVAL_MS]);
    expect(s.calls).toEqual(["zenn:zz", `sleep:${ARTICLE_REQUEST_INTERVAL_MS}`, "qiita:qq"]);
  });

  it("同じ日本時間の日の 2 回目は skipped で、fetcher を呼ばない", async () => {
    const s = setup();
    await runArticleIngest(s.deps);
    const before = s.fetchCount();
    s.setTime("2026-12-12T14:59:59Z");
    const second = await runArticleIngest(s.deps);
    expect(second).toEqual({ status: "skipped", requests: 0, saved: 0, failed: 0 });
    expect(s.fetchCount()).toBe(before);
  });

  it("日本時間で日付が変わる（UTC 15:00）とまた走る", async () => {
    const s = setup({ start: "2026-12-12T14:59:59Z" });
    expect((await runArticleIngest(s.deps)).status).toBe("done");
    s.setTime("2026-12-12T15:00:00Z");
    expect(jstDay(new Date("2026-12-12T15:00:00Z"))).toBe("2026-12-13");
    const next = await runArticleIngest(s.deps);
    expect(next.status).toBe("done");
    expect(next.requests).toBe(2);
  });

  it("壊れた返事は failed に数えて、ほかは保存される", async () => {
    const s = setup({ pages: [{ articles: "壊れている" }, qiitaFixture] });
    const result = await runArticleIngest(s.deps);
    expect(result.failed).toBe(1);
    expect(result.requests).toBe(2);
    expect(result.saved).toBe(qiitaFixture.length);
    expect(await s.store.listArticles("u1")).toHaveLength(qiitaFixture.length);
  });

  it("上限の回数を超えて取らない", async () => {
    const targets = Array.from({ length: 15 }, (_, i) => ({
      userId: `u${i}`,
      zennUsername: `z${i}`,
      qiitaUsername: `q${i}`,
    }));
    const s = setup({ targets });
    const result = await runArticleIngest(s.deps);
    expect(result.requests).toBe(MAX_ARTICLE_REQUESTS_PER_RUN);
    expect(s.fetchCount()).toBe(MAX_ARTICLE_REQUESTS_PER_RUN);
    expect(s.sleeps).toHaveLength(MAX_ARTICLE_REQUESTS_PER_RUN - 1);
  });

  it("名前の無いサイトは取らず、1 利用者 1 サイト 1 回だけ（2 ページ目を要求しない）", async () => {
    const s = setup({ targets: [{ userId: "u1", zennUsername: "zz" }] });
    const result = await runArticleIngest(s.deps);
    expect(result.requests).toBe(1);
    expect(s.calls).toEqual(["zenn:zz"]);
    expect(s.sleeps).toEqual([]);
  });

  it("保存した件数が ArticleStore と合い、次の実行では置き換わる", async () => {
    const s = setup();
    const result = await runArticleIngest({ ...s.deps, fetcher: createFixtureArticleFetcher() });
    expect(result.saved).toBe(perUser);
    expect(await s.store.listArticles("u1")).toHaveLength(perUser);

    s.setTime("2026-12-13T03:00:00Z");
    const emptyZenn = { articles: [] };
    await runArticleIngest({
      ...s.deps,
      fetcher: {
        fetchZennLatest: async () => emptyZenn,
        fetchQiitaLatest: async () => qiitaFixture,
      },
    });
    expect(await s.store.listArticles("u1")).toHaveLength(qiitaFixture.length);
  });
});

describe("URL の組み立て", () => {
  it("Zenn は新しい順、Qiita は 1 ページ目", () => {
    expect(zennArticlesUrl("a b")).toBe(
      "https://zenn.dev/api/articles?username=a%20b&order=latest",
    );
    expect(qiitaItemsUrl("foo")).toBe(
      "https://qiita.com/api/v2/users/foo/items?page=1&per_page=100",
    );
  });
});
