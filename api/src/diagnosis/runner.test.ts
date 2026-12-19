import Anthropic from "@anthropic-ai/sdk";
import { DiagnosisSchema } from "@next-commit/shared";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryUsageLimiter,
  createPraiseWriter,
  PRAISE_TOOL_NAME,
  type PraiseInput,
  type PraiseWriter,
} from "../ai/praise";
import { createApp } from "../app";
import { createDebugAuth } from "../auth";
import { createFakeGithubLoginResolver } from "../auth/github-login";
import { githubResponseToEvidences } from "../evidence/github";
import sophomoreFixture from "../fixtures/github-sophomore.json";
import { createMemoryStore } from "../store";
import { createFixturePraiseWriter } from "./fixture-praise";
import { createDiagnosisRunner } from "./runner";
import { createFixtureActivitySource, createFixtureEventSource, FIXTURE_LOGINS } from "./sources";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const NOW = "2026-12-12T12:00:00+09:00";

// 本物の Claude は呼ばない。msw で api.anthropic.com を偽物にする。
let claudeReplies: Array<unknown> = [];
const server = setupServer(
  http.post("https://api.anthropic.com/v1/messages", async () => {
    const next = claudeReplies.shift();
    if (!next) return HttpResponse.json({ error: "返事の用意が無い" }, { status: 500 });
    return HttpResponse.json(next as Record<string, unknown>);
  }),
);
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  claudeReplies = [];
});
afterAll(() => server.close());

function makeApp(praiseWriter: PraiseWriter = createFixturePraiseWriter()) {
  const store = createMemoryStore();
  let sequence = 0;
  const runner = createDiagnosisRunner({
    activity: createFixtureActivitySource(),
    events: createFixtureEventSource({ fetchedAt: NOW }),
    praiseWriter,
    store,
    now: () => NOW,
    newId: () => `diag_test_${++sequence}`,
  });
  return createApp({ store, runner, auth: createDebugAuth(USER_ID) });
}

const post = (app: ReturnType<typeof makeApp>, githubLogin: string, interests: string[] = []) =>
  app.request("/api/diagnoses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ githubLogin, interests }),
  });

describe("POST /api/diagnoses", () => {
  it("2 年生：201、形が正しく、根拠 ID が実在、diff は null、イベントは 1〜3 件", async () => {
    const res = await post(makeApp(), FIXTURE_LOGINS.sophomore, ["react"]);
    expect(res.status).toBe(201);
    const diagnosis = DiagnosisSchema.parse(await res.json());
    const ids = new Set(diagnosis.evidences.map((e) => e.id));
    expect(diagnosis.id).toBe("diag_test_1");
    expect(diagnosis.createdAt).toBe(NOW);
    expect(diagnosis.ai.praises.length).toBeGreaterThanOrEqual(1);
    for (const praise of diagnosis.ai.praises) {
      for (const id of praise.evidenceIds) expect(ids.has(id)).toBe(true);
    }
    expect(diagnosis.evidences.some((e) => e.kind === "article")).toBe(true);
    expect(diagnosis.level.level).toBeGreaterThanOrEqual(1);
    expect(diagnosis.diff).toBeNull();
    expect(diagnosis.eventCandidates.length).toBeGreaterThanOrEqual(1);
    expect(diagnosis.eventCandidates.length).toBeLessThanOrEqual(3);
    expect(diagnosis.ai.recommendedEvents.length).toBeLessThanOrEqual(1);
  });

  it("1 年生：201。同じ利用者でもう一度 POST すると diff に前回の id とレベルが入る", async () => {
    const app = makeApp();
    const first = DiagnosisSchema.parse(await (await post(app, FIXTURE_LOGINS.freshman)).json());
    expect(first.diff).toBeNull();
    expect(first.evidences.every((e) => e.kind === "github_repo")).toBe(true);

    const res = await post(app, FIXTURE_LOGINS.freshman);
    expect(res.status).toBe(201);
    const second = DiagnosisSchema.parse(await res.json());
    expect(second.id).toBe("diag_test_2");
    expect(second.diff?.previousDiagnosisId).toBe(first.id);
    expect(second.diff?.previousLevel).toBe(first.level.level);
    expect(second.diff?.levelChange).toBe(0);
    expect(second.diff?.newEvidenceIds).toEqual([]);
  });

  it("前回より活動が増えると、diff にレベルの変化と新しい根拠が入り、初回は diff が null", async () => {
    const store = createMemoryStore();
    const fixtures = createFixtureActivitySource();
    // 1 回目は 1 年生の活動、2 回目は 2 年生の活動（Zenn・Qiita の記事つき）を返す。
    const logins = [FIXTURE_LOGINS.freshman, FIXTURE_LOGINS.sophomore];
    let call = 0;
    let sequence = 0;
    const runner = createDiagnosisRunner({
      activity: { fetchActivity: () => fixtures.fetchActivity(logins[call++] ?? "") },
      events: createFixtureEventSource({ fetchedAt: NOW }),
      praiseWriter: createFixturePraiseWriter(),
      store,
      now: () => NOW,
      newId: () => `diag_test_${++sequence}`,
    });
    const app = createApp({ store, runner, auth: createDebugAuth(USER_ID) });

    const first = DiagnosisSchema.parse(await (await post(app, "x")).json());
    expect(first.diff).toBeNull();
    const second = DiagnosisSchema.parse(await (await post(app, "x")).json());
    expect(second.diff?.previousDiagnosisId).toBe(first.id);
    expect(second.diff?.previousLevel).toBe(first.level.level);
    expect(second.diff?.levelChange).toBe(second.level.level - first.level.level);
    const firstIds = new Set(first.evidences.map((e) => e.id));
    const expectedNew = second.evidences.map((e) => e.id).filter((id) => !firstIds.has(id));
    expect(expectedNew.length).toBeGreaterThan(0);
    expect(second.diff?.newEvidenceIds).toEqual(expectedNew);
    expect(second.diff?.countsDelta.articles).toBeGreaterThan(0);
    // 保存されたいちばん新しい診断は 2 回目。
    expect((await store.getLatest(USER_ID))?.id).toBe(second.id);
  });

  it("知らない login：根拠 0 件なのでほめる点を作れず 422（診断は保存しない）", async () => {
    const app = makeApp();
    const res = await post(app, "nobody-known");
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: { code: "no_evidence" } });
    expect((await app.request("/api/diagnoses/latest")).status).toBe(404);
  });

  it("公開の活動が 0 件でも、答えが 1 つでもあれば、答えだけを根拠に 201（Q43）", async () => {
    const seen: PraiseInput[] = [];
    const base = createFixturePraiseWriter();
    const recording: PraiseWriter = {
      writePraise(input) {
        seen.push(input);
        return base.writePraise(input);
      },
    };
    const app = makeApp(recording);
    const res = await app.request("/api/diagnoses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        githubLogin: "nobody-known",
        interests: [],
        answers: [{ questionId: "q_best_work", answerText: "友だちと作った時間割アプリ" }],
      }),
    });
    expect(res.status).toBe(201);
    const diagnosis = DiagnosisSchema.parse(await res.json());
    expect(diagnosis.evidences.map((e) => e.kind)).toEqual(["answer"]);
    expect(diagnosis.level.level).toBe(1);
    expect(diagnosis.level.counts).toEqual({
      githubRepos: 0,
      githubCommits: 0,
      articles: 0,
      eventsAttended: 0,
    });
    // AI に渡したのも、答えの根拠だけ。
    expect(seen).toHaveLength(1);
    expect(seen[0]?.evidences.every((e) => e.kind === "answer" || e.kind === "self_report")).toBe(
      true,
    );
  });

  it("公開の活動も答えも 0 件なら、今までどおり 422 no_evidence（AI を呼ばない）", async () => {
    let called = 0;
    const counting: PraiseWriter = {
      async writePraise() {
        called += 1;
        throw new Error("呼ばれないはず");
      },
    };
    const res = await post(makeApp(counting), "nobody-known");
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: { code: "no_evidence" } });
    expect(called).toBe(0);
  });

  it("書き手が ok: false を返すと 502", async () => {
    const failing: PraiseWriter = {
      async writePraise() {
        return { ok: false, reason: "上限に達した", attempts: 0 };
      },
    };
    const res = await post(makeApp(failing), FIXTURE_LOGINS.sophomore);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: {
        code: "ai_failed",
        message: "AI の呼び出しに失敗しました。少し待ってから試してください。",
      },
    });
  });

  it("上限を使い切った利用者は、GitHub を 1 回も呼ばずに 429 rate_limited", async () => {
    const limiter = createMemoryUsageLimiter({ now: () => new Date(NOW), limitPerDay: 1 });
    limiter.tryConsume(USER_ID);
    let activityCalls = 0;
    let eventCalls = 0;
    const store = createMemoryStore();
    const runner = createDiagnosisRunner({
      activity: {
        async fetchActivity() {
          activityCalls++;
          throw new Error("呼ばれてはいけない");
        },
      },
      events: {
        async listEvents() {
          eventCalls++;
          return [];
        },
      },
      praiseWriter: createFixturePraiseWriter(),
      limiter,
      store,
      now: () => NOW,
      newId: () => "diag_x",
    });
    const app = createApp({ store, runner, auth: createDebugAuth(USER_ID) });
    const res = await post(app, FIXTURE_LOGINS.sophomore);
    expect(res.status).toBe(429);
    // 1 日の上限は、1 時間の上限（rate_limited_hourly）ではなく rate_limited のまま。
    expect(await res.json()).toEqual({
      error: {
        code: "rate_limited",
        message: "今日の診断はここまでです。明日また試してください。",
      },
    });
    expect(activityCalls).toBe(0);
    expect(eventCalls).toBe(0);
  });

  it("残りがある利用者は、GitHub の取得に進む（残りを見ても数えない）", async () => {
    const limiter = createMemoryUsageLimiter({ now: () => new Date(NOW), limitPerDay: 1 });
    const store = createMemoryStore();
    const runner = createDiagnosisRunner({
      activity: createFixtureActivitySource(),
      events: createFixtureEventSource({ fetchedAt: NOW }),
      praiseWriter: createFixturePraiseWriter(),
      limiter,
      store,
      now: () => NOW,
      newId: () => "diag_x",
    });
    const app = createApp({ store, runner, auth: createDebugAuth(USER_ID) });
    expect((await post(app, FIXTURE_LOGINS.sophomore)).status).toBe(201);
    expect(limiter.hasRemaining(USER_ID)).toBe(true);
  });

  it("書き手が上限（limited: true）を返すと 429 rate_limited で、画面に出せる日本語の文", async () => {
    const limited: PraiseWriter = {
      async writePraise() {
        return { ok: false, limited: true, attempts: 0 };
      },
    };
    const app = makeApp(limited);
    const res = await post(app, FIXTURE_LOGINS.sophomore);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: {
        code: "rate_limited",
        message: "今日の診断はここまでです。明日また試してください。",
      },
    });
    expect((await app.request("/api/diagnoses/latest")).status).toBe(404);
  });

  it("上限 0 の本物の書き手でも 429 rate_limited（Claude には届かない）", async () => {
    const writer = createPraiseWriter({
      client: new Anthropic({ apiKey: "test-key", maxRetries: 0 }),
      limiter: createMemoryUsageLimiter({ now: () => new Date(NOW), limitPerDay: 0 }),
    });
    const res = await post(makeApp(writer), FIXTURE_LOGINS.sophomore);
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: { code: "rate_limited" } });
  });

  it("上限まで使った limiter なら、次の診断は 429", async () => {
    const writer = createPraiseWriter({
      client: new Anthropic({ apiKey: "test-key", maxRetries: 0 }),
      limiter: createMemoryUsageLimiter({ now: () => new Date(NOW), limitPerDay: 1 }),
    });
    claudeReplies = [];
    // 1 回目は返事が無く（500）、回数だけ 1 つ使う。作り直しは上限で 429。
    const res = await post(makeApp(writer), FIXTURE_LOGINS.sophomore);
    expect(res.status).toBe(429);
  });

  it("書き手がない根拠 ID を返すと 502 ai_invalid で、保存されない", async () => {
    const lying: PraiseWriter = {
      async writePraise() {
        return {
          ok: true,
          attempts: 1,
          output: {
            praises: [{ text: "ほめる", evidenceIds: ["ev_not_exist"] }],
            gaps: [],
            nextActions: [{ title: "公開する", detail: "作ったものを公開する" }],
            recommendedEvents: [],
            model: "claude-sonnet-5-5",
          },
        };
      },
    };
    const app = makeApp(lying);
    const res = await post(app, FIXTURE_LOGINS.sophomore);
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("ai_invalid");
    // 内部の形（根拠 ID・Zod の path）は返さない。
    expect(body.error.message).not.toContain("ev_not_exist");
    expect(body.error.message).not.toContain("praises");
    expect((await app.request("/api/diagnoses/latest")).status).toBe(404);
  });

  it("本物の createPraiseWriter ＋ 偽の Claude（msw）で 1 回通る", async () => {
    const evidenceId = githubResponseToEvidences(sophomoreFixture)[0]?.id ?? "";
    claudeReplies = [
      {
        id: "msg_test",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-5-5",
        content: [
          {
            type: "tool_use",
            id: "toolu_test",
            name: PRAISE_TOOL_NAME,
            input: {
              praises: [{ text: "コミットを重ねている", evidenceIds: [evidenceId] }],
              gaps: [],
              nextActions: [{ title: "公開する", detail: "作ったものを公開する" }],
              recommendedEvents: [],
            },
          },
        ],
        stop_reason: "tool_use",
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    ];
    const writer = createPraiseWriter({
      client: new Anthropic({ apiKey: "test-dummy-key", maxRetries: 0 }),
      limiter: createMemoryUsageLimiter({ now: () => new Date("2026-12-12T00:00:00Z") }),
    });
    const res = await post(makeApp(writer), FIXTURE_LOGINS.sophomore);
    expect(res.status).toBe(201);
    const diagnosis = DiagnosisSchema.parse(await res.json());
    expect(diagnosis.ai.model).toBe("claude-sonnet-5-5");
    expect(diagnosis.ai.praises[0]?.evidenceIds).toEqual([evidenceId]);
  });

  it("POST のあと GET /api/diagnoses/latest がその診断を返す", async () => {
    const app = makeApp();
    const created = await (await post(app, FIXTURE_LOGINS.sophomore)).json();
    const res = await app.request("/api/diagnoses/latest");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(created);
  });
});

describe("POST /api/diagnoses の本人の login", () => {
  function makeLoginApp(logins?: Record<string, string | null>) {
    const store = createMemoryStore();
    const runner = createDiagnosisRunner({
      activity: createFixtureActivitySource(),
      events: createFixtureEventSource({ fetchedAt: NOW }),
      praiseWriter: createFixturePraiseWriter(),
      store,
      now: () => NOW,
      newId: () => "diag_login_1",
    });
    return createApp({
      store,
      runner,
      auth: createDebugAuth(USER_ID),
      githubLoginResolver: logins ? createFakeGithubLoginResolver(logins) : undefined,
    });
  }

  it("本人の login なら 201（大文字小文字・前後の空白は区別しない）", async () => {
    const app = makeLoginApp({ [USER_ID]: ` ${FIXTURE_LOGINS.sophomore.toUpperCase()} ` });
    expect((await post(app, FIXTURE_LOGINS.sophomore)).status).toBe(201);
  });

  it("他人の login なら 403 forbidden_login で、保存しない", async () => {
    const app = makeLoginApp({ [USER_ID]: FIXTURE_LOGINS.freshman });
    const res = await post(app, FIXTURE_LOGINS.sophomore);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: { code: "forbidden_login", message: "自分の GitHub アカウントだけ診断できます。" },
    });
    expect((await app.request("/api/diagnoses/latest")).status).toBe(404);
  });

  it("本人の login を引けない（null・知らない利用者）なら 403、resolver が無い口は今までどおり 201", async () => {
    const login = FIXTURE_LOGINS.sophomore;
    const unresolved = await post(makeLoginApp({ [USER_ID]: null }), login);
    expect(unresolved.status).toBe(403);
    const unknownUser = await post(makeLoginApp({}), login);
    expect(unknownUser.status).toBe(403);
    const noResolver = await post(makeLoginApp(), login);
    expect(noResolver.status).toBe(201);
  });
});
