import { DiagnosisSchema, ERROR_MESSAGES } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import activityExample from "../../shared/examples/some-activity.json";
import { createFakeAccessTokenVerifier } from "./auth";
import { createFakeGithubLoginResolver } from "./auth/github-login";
import type { Db } from "./db/client";
import boardFixture from "./fixtures/challenge-board-items.json";
import connpassFixture from "./fixtures/connpass-events.json";
import worker from "./index";
import type { BoardFetcher } from "./ingest/challenge-board";
import type { ConnpassFetcher } from "./ingest/connpass";
import { createMemoryIngestRunLog } from "./ingest/connpass";
import {
  API_ENV_NAMES,
  createProductionApp,
  lazyPraiseWriter,
  missingEnvNames,
  type ProductionEnv,
  runScheduledIngest,
} from "./production";
import { createMemoryEventStore } from "./store/events";

const sample = DiagnosisSchema.parse(activityExample);

// 値はテスト用の作り物。外には出ない（接続も呼び出しもしない）。
const fullEnv: ProductionEnv = {
  ANTHROPIC_API_KEY: "test-anthropic",
  GITHUB_TOKEN: "test-github",
  SUPABASE_URL: "https://example.supabase.test",
  DATABASE_URL: "postgres://user:pass@localhost:1/db",
  CONNPASS_API_KEY: "test-connpass",
  ALLOWED_ORIGIN: "https://app.example.test",
};

// 呼ばれたら落ちる DB。認証で止まる道では、DB に触れないことも確かめる。
const untouchableDb = new Proxy(
  {},
  {
    get() {
      throw new Error("DB に触れてはいけない");
    },
  },
) as unknown as Db;

describe("必要な環境変数が欠けたとき", () => {
  it("missingEnvNames は欠けた名前だけ返し、空白だけの値も欠けとみなす", () => {
    expect(missingEnvNames({}, API_ENV_NAMES)).toEqual([...API_ENV_NAMES]);
    expect(missingEnvNames({ ...fullEnv, GITHUB_TOKEN: "  " }, API_ENV_NAMES)).toEqual([
      "GITHUB_TOKEN",
    ]);
    expect(missingEnvNames(fullEnv, API_ENV_NAMES)).toEqual([]);
  });

  it("503 misconfigured を返し、見本の診断には戻らない（値も出さない）", async () => {
    const app = createProductionApp({ ...fullEnv, DATABASE_URL: undefined });
    for (const path of ["/api/diagnoses/latest", "/api/health"]) {
      const res = await app.request(path, { headers: { "X-Debug-User-Id": sample.userId } });
      expect(res.status).toBe(503);
      const text = await res.text();
      const body = JSON.parse(text) as { error: { code: string; message: string } };
      expect(body.error.code).toBe("misconfigured");
      // 欠けている名前は返事に出さない（決まった文だけ）。
      expect(body.error.message).toBe(ERROR_MESSAGES.misconfigured);
      expect(text).not.toContain("DATABASE_URL");
      expect(text).not.toContain(sample.id);
      for (const value of Object.values(fullEnv)) {
        if (value) expect(text).not.toContain(value);
      }
    }
  });

  it("env が空の default export の fetch も 503 misconfigured", async () => {
    const res = await worker.fetch(new Request("https://example.test/api/health"), {});
    expect(res.status).toBe(503);
  });
});

describe("本番の入り口のログイン", () => {
  const app = createProductionApp(fullEnv, { db: untouchableDb });

  it("X-Debug-User-Id だけでは見本の利用者にならず、401 unauthorized", async () => {
    const res = await app.request("/api/diagnoses/latest", {
      headers: { "X-Debug-User-Id": sample.userId },
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("unauthorized");
  });

  it("Bearer が無い・壊れている・確かめに通らないときも 401", async () => {
    for (const headers of [
      {},
      { Authorization: "Bearer" },
      { Authorization: "Bearer not-a-jwt" },
      { Authorization: "Basic abc", "X-Debug-User-Id": sample.userId },
    ]) {
      const res = await app.request("/api/diagnoses/latest", { headers });
      expect(res.status).toBe(401);
    }
  });

  it("ログインが要らない道（問いの一覧）は DB に触れずに返る", async () => {
    const res = await app.request("/api/questions");
    expect(res.status).toBe(200);
  });

  it("本番は OpenAPI の文書を出さない（/api/doc・/api/openapi.json はログインなしで 401）", async () => {
    for (const path of ["/api/doc", "/api/openapi.json"]) {
      const res = await app.request(path);
      expect(res.status).toBe(401);
      expect(await res.text()).not.toContain("openapi");
    }
  });
});

describe("本番の入り口で診断できるのは本人の login だけ", () => {
  const verifier = createFakeAccessTokenVerifier({
    "token-a": sample.userId,
    "token-b": "44444444-4444-4444-8444-444444444444",
  });
  const app = createProductionApp(fullEnv, {
    db: untouchableDb,
    verifier,
    githubLoginResolver: createFakeGithubLoginResolver({
      [sample.userId]: "octocat",
      "44444444-4444-4444-8444-444444444444": null,
    }),
  });
  const post = (token: string, githubLogin: string) =>
    app.request("/api/diagnoses", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ githubLogin, interests: [] }),
    });

  it("他人の login は 403 forbidden_login（DB には触れない）", async () => {
    const res = await post("token-a", "someone-else");
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: "forbidden_login" } });
  });

  it("本人の login を引けない利用者（null）は 403 forbidden_login", async () => {
    const res = await post("token-b", "octocat");
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: "forbidden_login" } });
  });
});

describe("scheduled（毎日の取り込み）", () => {
  function makeFetcher() {
    const queries: { keyword: string; start: number; count: number }[] = [];
    const fetcher: ConnpassFetcher = {
      async fetchPage(query) {
        queries.push(query);
        return connpassFixture;
      },
    };
    return { fetcher, queries };
  }

  it("取り込みを呼んで保存する（偽の取得・メモリの保存）", async () => {
    const { fetcher, queries } = makeFetcher();
    const store = createMemoryEventStore();
    const sleeps: number[] = [];
    const result = await runScheduledIngest(
      { EVENTS_SOURCE: "connpass" },
      {
        fetcher,
        store,
        runLog: createMemoryIngestRunLog(),
        now: () => new Date("2026-12-13T20:00:00Z"),
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );
    expect(result.status).toBe("done");
    expect(queries.length).toBe(result.requests);
    expect(queries.length).toBeGreaterThan(0);
    expect(result.saved).toBeGreaterThan(0);
    expect((await store.listEvents()).length).toBeGreaterThan(0);
    expect(sleeps).toEqual(Array(queries.length - 1).fill(12_000));
  });

  it("env が空なら、足りない名前だけを書いて投げる", async () => {
    const control = { scheduledTime: 0, cron: "0 20 * * *" };
    // 既定（EVENTS_SOURCE なし）は掲示板。キーは要らず、DATABASE_URL だけが足りない
    await expect(worker.scheduled(control, {})).rejects.toThrow(/DATABASE_URL/);
    await expect(worker.scheduled(control, { EVENTS_SOURCE: "connpass" })).rejects.toThrow(
      /CONNPASS_API_KEY, DATABASE_URL/,
    );
    const error = await runScheduledIngest(
      { EVENTS_SOURCE: "connpass", CONNPASS_API_KEY: "secret-value" },
      {},
    ).catch((e: unknown) => e);
    expect((error as Error).message).toContain("DATABASE_URL");
    expect((error as Error).message).not.toContain("secret-value");
  });

  describe("EVENTS_SOURCE の切り替え（どちらか一方だけが動く）", () => {
    const overrides = () => ({
      store: createMemoryEventStore(),
      runLog: createMemoryIngestRunLog(),
      now: () => new Date("2026-12-15T20:00:00Z"),
      sleep: async () => {},
    });

    function spies() {
      const calls = { board: 0, connpass: 0 };
      const boardFetcher: BoardFetcher = {
        async fetchItems() {
          calls.board += 1;
          return boardFixture;
        },
      };
      const fetcher: ConnpassFetcher = {
        async fetchPage() {
          calls.connpass += 1;
          return connpassFixture;
        },
      };
      return { calls, boardFetcher, fetcher };
    }

    it("無ければ掲示板（connpass は読まない）", async () => {
      const { calls, boardFetcher, fetcher } = spies();
      const o = overrides();
      const result = await runScheduledIngest({}, { ...o, boardFetcher, fetcher });
      expect(result.status).toBe("done");
      expect(calls).toEqual({ board: 1, connpass: 0 });
      expect((await o.store.listEvents()).every((e) => e.source === "challenge_board")).toBe(true);
    });

    it("challenge_board を選ぶと掲示板だけ", async () => {
      const { calls, boardFetcher, fetcher } = spies();
      await runScheduledIngest(
        { EVENTS_SOURCE: "challenge_board" },
        { ...overrides(), boardFetcher, fetcher },
      );
      expect(calls).toEqual({ board: 1, connpass: 0 });
    });

    it("connpass を選ぶと connpass だけ（掲示板は読まない）", async () => {
      const { calls, boardFetcher, fetcher } = spies();
      const o = overrides();
      await runScheduledIngest({ EVENTS_SOURCE: "connpass" }, { ...o, boardFetcher, fetcher });
      expect(calls.board).toBe(0);
      expect(calls.connpass).toBeGreaterThan(0);
      expect((await o.store.listEvents()).every((e) => e.source === "connpass")).toBe(true);
    });

    it("知らない値は、その値を書かずに投げる", async () => {
      const error = await runScheduledIngest({ EVENTS_SOURCE: "zzz-secret" }, overrides()).catch(
        (e: unknown) => e,
      );
      expect((error as Error).message).toContain("EVENTS_SOURCE");
      expect((error as Error).message).not.toContain("zzz-secret");
    });
  });
});

describe("lazyPraiseWriter（書き手を、初めて要るときに作る）", () => {
  it("writePraise が呼ばれるまで作らず、2 回呼んでも作るのは 1 回だけ", async () => {
    let created = 0;
    const writer = lazyPraiseWriter(() => {
      created += 1;
      return { writePraise: async () => ({ ok: false, reason: "test" }) as never };
    });
    expect(created).toBe(0);
    await writer.writePraise({} as never);
    await writer.writePraise({} as never);
    expect(created).toBe(1);
  });
});
