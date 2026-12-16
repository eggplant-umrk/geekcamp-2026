import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { createDebugAuth } from "../auth";
import { createDiagnosisRunner } from "../diagnosis/runner";
import {
  createFixtureActivitySource,
  createFixtureEventSource,
  FIXTURE_LOGINS,
} from "../diagnosis/sources";
import { githubResponseToEvidences } from "../evidence/github";
import sophomoreFixture from "../fixtures/github-sophomore.json";
import { createMemoryStore } from "../store";
import { createAnthropicClient } from "./client";
import {
  createMemoryUsageLimiter,
  createPraiseWriter,
  GLOBAL_USAGE_USER_ID,
  PRAISE_TOOL_NAME,
  withGlobalUsageLimit,
} from "./praise";

// 全員の合計の 1 日の上限と、SDK の自動の再試行を確かめる。本物の Claude は呼ばない。

const NOW = "2026-12-12T12:00:00+09:00";
const now = () => new Date(NOW);
const USERS = [
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333",
];

function limiters(perUser: number, global: number) {
  const user = createMemoryUsageLimiter({ now, limitPerDay: perUser });
  const all = createMemoryUsageLimiter({ now, limitPerDay: global });
  return { user, all, both: withGlobalUsageLimit(user, all) };
}

describe("withGlobalUsageLimit", () => {
  it("別の人でも、全員の合計が上限に届くと false", async () => {
    const { both } = limiters(10, 2);
    expect(await both.tryConsume(USERS[0] as string)).toBe(true);
    expect(await both.tryConsume(USERS[1] as string)).toBe(true);
    expect(await both.tryConsume(USERS[2] as string)).toBe(false);
    expect(await both.hasRemaining(USERS[2] as string)).toBe(false);
  });

  it("1 人の上限に当たった人の要求は、全員の枠を使わない（連打で全員の枠を減らせない）", async () => {
    const { both, all } = limiters(1, 5);
    expect(await both.tryConsume(USERS[0] as string)).toBe(true);
    for (let i = 0; i < 20; i++) expect(await both.tryConsume(USERS[0] as string)).toBe(false);
    // 全員の枠は 1 つしか減っていない（残り 4）。
    for (let i = 0; i < 4; i++) expect(await all.tryConsume(GLOBAL_USAGE_USER_ID)).toBe(true);
    expect(await all.tryConsume(GLOBAL_USAGE_USER_ID)).toBe(false);
  });

  it("全員の数は、ログインの ID と重ならない固定の ID で数える", () => {
    expect(GLOBAL_USAGE_USER_ID).toBe("00000000-0000-0000-0000-000000000000");
    expect(USERS).not.toContain(GLOBAL_USAGE_USER_ID);
  });
});

describe("全員の合計の上限（診断の流れ）", () => {
  it("3 人目は 429 rate_limited になり、Claude は呼ばれない", async () => {
    const evidenceId = githubResponseToEvidences(sophomoreFixture)[0]?.id ?? "";
    let claudeCalls = 0;
    const client = {
      messages: {
        async create() {
          claudeCalls++;
          return {
            content: [
              {
                type: "tool_use",
                id: "toolu_test",
                name: PRAISE_TOOL_NAME,
                input: {
                  praises: [{ text: "作品を公開しています。", evidenceIds: [evidenceId] }],
                  gaps: [],
                  nextActions: [{ title: "次の一歩", detail: "作品を 1 つ公開する。" }],
                  recommendedEvents: [],
                },
              },
            ],
          };
        },
      },
    } as unknown as Anthropic;
    const { both } = limiters(10, 2);
    const store = createMemoryStore();
    let sequence = 0;
    const runner = createDiagnosisRunner({
      activity: createFixtureActivitySource(),
      events: createFixtureEventSource({ fetchedAt: NOW }),
      praiseWriter: createPraiseWriter({ client, limiter: both }),
      limiter: both,
      store,
      now: () => NOW,
      newId: () => `diag_test_${++sequence}`,
    });
    const statuses: number[] = [];
    const codes: unknown[] = [];
    for (const userId of USERS) {
      const app = createApp({ store, runner, auth: createDebugAuth(userId) });
      const res = await app.request("/api/diagnoses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ githubLogin: FIXTURE_LOGINS.sophomore, interests: [] }),
      });
      statuses.push(res.status);
      codes.push(((await res.json()) as { error?: { code?: string } }).error?.code);
    }
    expect(statuses).toEqual([201, 201, 429]);
    expect(codes[2]).toBe("rate_limited");
    expect(claudeCalls).toBe(2);
  });
});

describe("createAnthropicClient", () => {
  it("SDK の自動の再試行は 0（数えずに Claude を呼ばない）", () => {
    const client = createAnthropicClient({ ANTHROPIC_API_KEY: "test-dummy-key" });
    expect(client.maxRetries).toBe(0);
  });
});
