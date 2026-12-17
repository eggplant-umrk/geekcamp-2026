import { describe, expect, it } from "vitest";
import type { PraiseWriter } from "../ai/praise";
import { createApp } from "../app";
import { createDebugAuth } from "../auth";
import { createMemoryStore, type DiagnosisStore } from "../store";
import {
  attemptStateFromRow,
  createMemoryAttemptStore,
  type DiagnosisAttemptStore,
  type ServedBy,
} from "./attempts";
import { createFixturePraiseWriter } from "./fixture-praise";
import { createMemoryDiagnosisRequestLimiter, type DiagnosisRequestLimiter } from "./hourly-limit";
import { createDiagnosisRunner } from "./runner";
import { createFixtureActivitySource, createFixtureEventSource, FIXTURE_LOGINS } from "./sources";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const NOW = "2026-12-17T12:00:00+09:00";
const REQUEST_ID = "0f8c2b1e-7d4a-4c1b-9a8e-1234567890ab";

/** 送り直しを試す app。AI（書き手）を呼んだ回数と、1 時間の上限の数え方を見る。 */
function makeApp(
  options: {
    hourlyLimit?: number;
    attempts?: DiagnosisAttemptStore;
    store?: DiagnosisStore;
    reports?: string[];
    /** 答えた口。予備の口（supabase）を試すときに渡す。 */
    servedBy?: ServedBy;
    /** 1 時間の上限。2 つの口で同じものを使う（DB で数えるのと同じ）ときに渡す。 */
    requestLimiter?: DiagnosisRequestLimiter;
    /** AI を呼んだ回数。2 つの口で合わせて数えるときに渡す。 */
    calls?: { ai: number };
  } = {},
) {
  const calls = options.calls ?? { ai: 0 };
  const fixture = createFixturePraiseWriter();
  const praiseWriter: PraiseWriter = {
    async writePraise(input) {
      calls.ai++;
      return fixture.writePraise(input);
    },
  };
  const store = options.store ?? createMemoryStore();
  const attempts = options.attempts ?? createMemoryAttemptStore();
  let sequence = 0;
  const runner = createDiagnosisRunner({
    activity: createFixtureActivitySource(),
    events: createFixtureEventSource({ fetchedAt: NOW }),
    praiseWriter,
    requestLimiter:
      options.requestLimiter ??
      createMemoryDiagnosisRequestLimiter({
        now: () => new Date(NOW),
        limitPerHour: options.hourlyLimit ?? 20,
      }),
    attempts,
    servedBy: options.servedBy ?? "cloudflare",
    store,
    now: () => NOW,
    newId: () => `diag_${++sequence}`,
  });
  const app = createApp({ store, runner, auth: createDebugAuth(USER_ID) });
  return { app, calls, attempts };
}

const post = (app: ReturnType<typeof makeApp>["app"], requestId?: string) =>
  app.request(`/api/diagnoses${requestId ? `?requestId=${requestId}` : ""}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ githubLogin: FIXTURE_LOGINS.sophomore, interests: [] }),
  });

/** 返事の JSON（テストで見る所だけの型）。 */
const read = async (res: Response) => (await res.json()) as { id: string; error: { code: string } };

describe("送り直し（同じ requestId）", () => {
  it("同じ requestId で 2 回送ると、同じ診断が返り、AI は 1 回・1 時間の上限も 1 回だけ数える", async () => {
    const { app, calls } = makeApp({ hourlyLimit: 1 });
    const first = await post(app, REQUEST_ID);
    expect(first.status).toBe(201);
    const second = await post(app, REQUEST_ID);
    expect(second.status).toBe(201);
    expect((await read(second)).id).toBe((await read(first)).id);
    expect(calls.ai).toBe(1);
  });

  it("違う requestId は、別の要求として数える（上限 1 なら 2 回目は 429）", async () => {
    const { app, calls } = makeApp({ hourlyLimit: 1 });
    expect((await post(app, REQUEST_ID)).status).toBe(201);
    expect((await post(app, "another-request-id-0001")).status).toBe(429);
    expect(calls.ai).toBe(1);
  });

  it("requestId が無い（古い画面）ときは、今までどおり毎回数える", async () => {
    const { app, calls } = makeApp({ hourlyLimit: 1 });
    expect((await post(app)).status).toBe(201);
    expect((await post(app)).status).toBe(429);
    expect(calls.ai).toBe(1);
  });

  it("AI の出力のあと、保存の前に落ちたときは、送り直しで AI を呼ばずに診断を作る", async () => {
    const memory = createMemoryStore();
    let failOnce = true;
    const store: DiagnosisStore = {
      ...memory,
      async save(diagnosis) {
        if (failOnce) {
          failOnce = false;
          throw new Error("落ちた（CPU の上限の代わり）");
        }
        return memory.save(diagnosis);
      },
    };
    const { app, calls } = makeApp({ hourlyLimit: 1, store });
    expect((await post(app, REQUEST_ID)).status).toBe(500);
    expect(calls.ai).toBe(1);
    const retried = await post(app, REQUEST_ID);
    expect(retried.status).toBe(201);
    // AI は 2 回呼ばない。1 時間の上限（1 回）も、送り直しでは数えない。
    expect(calls.ai).toBe(1);
  });

  it("1 時間の上限の 429 で止まった requestId を使い回しても、上限を飛ばせない（AI も呼ばない）", async () => {
    const { app, calls } = makeApp({ hourlyLimit: 1 });
    expect((await post(app, "first-request-0001")).status).toBe(201);
    expect((await post(app, REQUEST_ID)).status).toBe(429);
    expect((await post(app, REQUEST_ID)).status).toBe(429);
    expect((await post(app, REQUEST_ID)).status).toBe(429);
    expect(calls.ai).toBe(1);
  });

  it("数えて通ったあと AI の前に落ちた requestId は、送り直しで数えずに進む", async () => {
    const attempts = createMemoryAttemptStore();
    await attempts.begin(USER_ID, REQUEST_ID, "cloudflare");
    await attempts.markCounted(USER_ID, REQUEST_ID);
    // 上限 1 を、別の要求で使い切っておく。
    const { app, calls } = makeApp({ hourlyLimit: 1, attempts });
    expect((await post(app, "other-request-0001")).status).toBe(201);
    expect((await post(app, REQUEST_ID)).status).toBe(201);
    expect(calls.ai).toBe(2);
  });

  it("Cloudflare が AI のあと落ち、予備の口（supabase）に同じ requestId で送っても、AI も 1 時間の上限も 2 回数えない", async () => {
    // 2 つの口は、同じ DB（記録・診断・1 時間の上限）を見る。
    const attempts = createMemoryAttemptStore();
    const shared = createMemoryStore();
    const requestLimiter = createMemoryDiagnosisRequestLimiter({
      now: () => new Date(NOW),
      limitPerHour: 1,
    });
    const calls = { ai: 0 };
    let failOnce = true;
    const failingStore: DiagnosisStore = {
      ...shared,
      async save(diagnosis) {
        if (failOnce) {
          failOnce = false;
          throw new Error("落ちた（CPU の上限の代わり）");
        }
        return shared.save(diagnosis);
      },
    };
    const cloudflare = makeApp({ attempts, store: failingStore, requestLimiter, calls });
    const supabase = makeApp({
      attempts,
      store: shared,
      requestLimiter,
      calls,
      servedBy: "supabase",
    });
    expect((await post(cloudflare.app, REQUEST_ID)).status).toBe(500);
    const res = await post(supabase.app, REQUEST_ID);
    expect(res.status).toBe(201);
    expect(calls.ai).toBe(1);
    const row = attempts.rows.get(`${USER_ID}:${REQUEST_ID}`);
    expect(row?.servedBy).toBe("supabase");
    expect(row?.diagnosisId).toBe((await read(res)).id);
    // 1 時間の上限（1 回）は、最初の要求の 1 回だけ使った。別の要求はもう通らない。
    expect((await post(supabase.app, "another-request-0001")).status).toBe(429);
  });

  it("同じ requestId の要求が AI を呼んでいる途中なら、409 diagnosis_in_progress で AI を呼ばない", async () => {
    const attempts = createMemoryAttemptStore();
    await attempts.begin(USER_ID, REQUEST_ID, "cloudflare");
    await attempts.claimAi(USER_ID, REQUEST_ID);
    const { app, calls } = makeApp({ attempts });
    const res = await post(app, REQUEST_ID);
    expect(res.status).toBe(409);
    expect((await read(res)).error.code).toBe("diagnosis_in_progress");
    expect(calls.ai).toBe(0);
  });

  it("記録が使えない（表がまだ無いなど）ときは、記録なしで今までどおり診断を作る", async () => {
    const broken: DiagnosisAttemptStore = {
      begin: () => Promise.reject(new Error("relation does not exist")),
      markCounted: () => Promise.reject(new Error("x")),
      claimAi: () => Promise.reject(new Error("x")),
      saveAiOutput: () => Promise.reject(new Error("x")),
      finish: () => Promise.reject(new Error("x")),
    };
    const { app, calls } = makeApp({ attempts: broken });
    expect((await post(app, REQUEST_ID)).status).toBe(201);
    expect(calls.ai).toBe(1);
  });

  it("requestId の形が違うと 400 invalid_request", async () => {
    const { app, calls } = makeApp();
    const res = await post(app, "bad id!");
    expect(res.status).toBe(400);
    expect((await read(res)).error.code).toBe("invalid_request");
    expect(calls.ai).toBe(0);
  });

  it("答えた口（cloudflare）と、作れた診断の ID を記録に残す", async () => {
    const attempts = createMemoryAttemptStore();
    const { app } = makeApp({ attempts });
    const body = await read(await post(app, REQUEST_ID));
    const row = attempts.rows.get(`${USER_ID}:${REQUEST_ID}`);
    expect(row?.servedBy).toBe("cloudflare");
    expect(row?.diagnosisId).toBe(body.id);
  });
});

describe("記録の行から状態を決める", () => {
  it("1 時間の上限で数える前に止まった行は new（もう一度数える）", () => {
    expect(
      attemptStateFromRow({
        hourlyCounted: false,
        aiStartedAt: null,
        aiOutput: null,
        diagnosisId: null,
      }),
    ).toEqual({ kind: "new" });
  });

  it("診断があれば done、AI の出力だけなら ai_done、AI の途中なら null、数え済みなら counted", () => {
    expect(
      attemptStateFromRow({
        hourlyCounted: true,
        aiStartedAt: null,
        aiOutput: null,
        diagnosisId: "d1",
      }),
    ).toEqual({
      kind: "done",
      diagnosisId: "d1",
    });
    expect(
      attemptStateFromRow({
        hourlyCounted: true,
        aiStartedAt: new Date(),
        aiOutput: null,
        diagnosisId: null,
      }),
    ).toBeNull();
    expect(
      attemptStateFromRow({
        hourlyCounted: true,
        aiStartedAt: null,
        aiOutput: null,
        diagnosisId: null,
      }),
    ).toEqual({
      kind: "counted",
    });
    // 形の合わない出力は使わない（AI の途中と同じに扱い、呼ばない）。
    expect(
      attemptStateFromRow({
        hourlyCounted: true,
        aiStartedAt: new Date(),
        aiOutput: { x: 1 },
        diagnosisId: null,
      }),
    ).toBeNull();
  });
});
