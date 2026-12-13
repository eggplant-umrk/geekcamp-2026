import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { createDebugAuth, DEBUG_USER_HEADER } from "../auth";
import { createMemoryStore } from "../store";
import { canConsumeAtAll, createDrizzleDiagnosisRequestLimiter } from "../store/drizzle-usage";
import { DiagnosisError } from "./errors";
import { createFixturePraiseWriter } from "./fixture-praise";
import {
  createMemoryDiagnosisRequestLimiter,
  HOURLY_DIAGNOSIS_LIMIT,
  jstHour,
} from "./hourly-limit";
import { createDiagnosisRunner } from "./runner";
import {
  type ActivitySource,
  createFixtureActivitySource,
  createFixtureEventSource,
  FIXTURE_LOGINS,
} from "./sources";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const NOW = "2026-12-12T12:00:00+09:00";

/** 時計を動かせる app。GitHub（activity）の呼び出し回数も数える。 */
function makeApp(options: { limit: number; activity?: ActivitySource }) {
  let nowMs = new Date("2026-12-12T03:00:00Z").getTime();
  const calls = { activity: 0 };
  const base = options.activity ?? createFixtureActivitySource();
  const activity: ActivitySource = {
    async fetchActivity(login) {
      calls.activity++;
      return base.fetchActivity(login);
    },
  };
  const store = createMemoryStore();
  const runner = createDiagnosisRunner({
    activity,
    events: createFixtureEventSource({ fetchedAt: NOW }),
    praiseWriter: createFixturePraiseWriter(),
    requestLimiter: createMemoryDiagnosisRequestLimiter({
      now: () => new Date(nowMs),
      limitPerHour: options.limit,
    }),
    store,
    now: () => NOW,
    newId: () => `diag_${calls.activity}`,
  });
  const app = createApp({ store, runner, auth: createDebugAuth(USER_ID) });
  return {
    app,
    calls,
    advance: (ms: number) => {
      nowMs += ms;
    },
  };
}

const post = (
  app: ReturnType<typeof makeApp>["app"],
  login: string = FIXTURE_LOGINS.sophomore,
  userId?: string,
  answers?: unknown,
) =>
  app.request("/api/diagnoses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(userId ? { [DEBUG_USER_HEADER]: userId } : {}),
    },
    body: JSON.stringify({ githubLogin: login, interests: [], ...(answers ? { answers } : {}) }),
  });

describe("1 時間あたりの診断の要求の上限", () => {
  it("上限は docs/numbers.md と同じ 20 回（仮）", () => {
    expect(HOURLY_DIAGNOSIS_LIMIT).toBe(20);
  });

  it("上限まで通り、超えると 429 rate_limited_hourly（1 時間用の文）で GitHub を呼ばない", async () => {
    const { app, calls } = makeApp({ limit: 2 });
    expect((await post(app)).status).toBe(201);
    expect((await post(app)).status).toBe(201);
    expect(calls.activity).toBe(2);
    const res = await post(app);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: {
        code: "rate_limited_hourly",
        message: "短い時間に何度も診断しました。少し時間をおいてから試してください。",
      },
    });
    expect(calls.activity).toBe(2);
  });

  it("時間の枠（日本時間の 1 時間）が変わると、また通る", async () => {
    const { app, advance } = makeApp({ limit: 1 });
    // 03:00Z（日本時間 12:00）から 59 分後まで同じ枠。
    expect((await post(app)).status).toBe(201);
    advance(59 * 60 * 1000);
    expect((await post(app)).status).toBe(429);
    advance(60 * 1000);
    expect((await post(app)).status).toBe(201);
  });

  it("別の利用者は数えが別", async () => {
    const { app } = makeApp({ limit: 1 });
    expect((await post(app)).status).toBe(201);
    expect((await post(app)).status).toBe(429);
    expect((await post(app, FIXTURE_LOGINS.sophomore, OTHER_USER_ID)).status).toBe(201);
  });

  it("根拠が 0 件の 422 も数える", async () => {
    const { app, calls } = makeApp({ limit: 1 });
    expect((await post(app, "nobody-here")).status).toBe(422);
    expect((await post(app, "nobody-here")).status).toBe(429);
    expect(calls.activity).toBe(1);
  });

  it("GitHub が落ちた 502 も数える", async () => {
    const failing: ActivitySource = {
      async fetchActivity() {
        throw new DiagnosisError("github_unavailable");
      },
    };
    const { app, calls } = makeApp({ limit: 1, activity: failing });
    expect((await post(app)).status).toBe(502);
    expect((await post(app)).status).toBe(429);
    expect(calls.activity).toBe(1);
  });

  it("入力の確かめに落ちた 400 は数えない（確かめのあとに数える）", async () => {
    const { app } = makeApp({ limit: 1 });
    const bad = await app.request("/api/diagnoses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ githubLogin: "", interests: [] }),
    });
    expect(bad.status).toBe(400);
    const badAnswers = await post(app, FIXTURE_LOGINS.sophomore, undefined, [
      { questionId: "q_not_exist", answerText: "x" },
    ]);
    expect(badAnswers.status).toBe(400);
    expect((await post(app)).status).toBe(201);
  });
});

describe("日本時間の 1 時間の枠", () => {
  it("UTC の分が 00 になるところで変わる（日本時間の日付をまたぐところも）", () => {
    expect(jstHour(new Date("2026-12-12T03:59:59Z"))).toBe("2026-12-12T12");
    expect(jstHour(new Date("2026-12-12T04:00:00Z"))).toBe("2026-12-12T13");
    expect(jstHour(new Date("2026-12-12T14:59:59Z"))).toBe("2026-12-12T23");
    expect(jstHour(new Date("2026-12-12T15:00:00Z"))).toBe("2026-12-13T00");
  });
});

describe("メモリの上限", () => {
  it("上限 0 なら、1 回も通さない", () => {
    const limiter = createMemoryDiagnosisRequestLimiter({
      now: () => new Date("2026-12-12T03:00:00Z"),
      limitPerHour: 0,
    });
    expect(limiter.tryConsume(USER_ID)).toBe(false);
  });
});

describe("Drizzle の上限（DB は動かさない）", () => {
  it("上限が 0 以下なら、DB に触れずに false", async () => {
    const untouchable = new Proxy(
      {},
      {
        get() {
          throw new Error("DB に触れてはいけない");
        },
      },
    );
    const limiter = createDrizzleDiagnosisRequestLimiter(untouchable as never, {
      limitPerHour: 0,
    });
    expect(await limiter.tryConsume(USER_ID)).toBe(false);
    expect(canConsumeAtAll(0)).toBe(false);
  });
});
