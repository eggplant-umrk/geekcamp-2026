import Anthropic from "@anthropic-ai/sdk";
import { type Diagnosis, DiagnosisSchema } from "@next-commit/shared";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import example from "../../../shared/examples/some-activity.json";
import { ANTHROPIC_TIMEOUT_MS, createAnthropicClient } from "./client";
import {
  AI_MAX_TOKENS,
  AI_MODEL,
  createMemoryUsageLimiter,
  createPraiseWriter,
  DAILY_CALL_LIMIT,
  PRAISE_TOOL_NAME,
  type PraiseInput,
  type UsageLimiter,
  validatePraiseOutput,
} from "./praise";

// 本物の Claude は呼ばない。msw で api.anthropic.com を偽物にする。

const diagnosis: Diagnosis = DiagnosisSchema.parse(example);
const USER_ID = diagnosis.userId;

const input: PraiseInput = {
  userId: USER_ID,
  evidences: diagnosis.evidences,
  level: diagnosis.level,
  diff: diagnosis.diff,
  eventCandidates: diagnosis.eventCandidates,
};

// 例の JSON から model を除いたもの（AI が書く部分）。
const { model: _model, ...goodBody } = diagnosis.ai;

const badEvidenceBody = {
  ...goodBody,
  praises: [{ text: "ないものをほめる", evidenceIds: ["ev_not_exist"] }],
};
const badEventBody = {
  ...goodBody,
  recommendedEvents: [{ eventId: "evt_not_exist", reason: "ない" }],
};

/** Claude の返事（ツールを使った形）。 */
function toolUseResponse(toolInput: unknown) {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: AI_MODEL,
    content: [{ type: "tool_use", id: "toolu_test", name: PRAISE_TOOL_NAME, input: toolInput }],
    stop_reason: "tool_use",
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  };
}

const textResponse = {
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: AI_MODEL,
  content: [{ type: "text", text: "ツールを使わずに答える" }],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 1, output_tokens: 1 },
};

let replies: Array<() => Response> = [];
let requests: Array<Record<string, unknown>> = [];

const server = setupServer(
  http.post("https://api.anthropic.com/v1/messages", async ({ request }) => {
    requests.push((await request.json()) as Record<string, unknown>);
    const next = replies.shift();
    if (!next) return HttpResponse.json({ error: "返事の用意が無い" }, { status: 500 });
    return next();
  }),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  replies = [];
  requests = [];
});
afterAll(() => server.close());

const json = (body: unknown) => () => HttpResponse.json(body as Record<string, unknown>);

function makeWriter(limiter?: UsageLimiter) {
  const client = new Anthropic({ apiKey: "test-dummy-key", maxRetries: 0 });
  return createPraiseWriter({
    client,
    limiter: limiter ?? createMemoryUsageLimiter({ now: () => new Date("2026-12-12T00:00:00Z") }),
  });
}

describe("writePraise", () => {
  it("出力が上限で切れた（stop_reason が max_tokens）ら作り直し、通れば知らせ praise_max_tokens_retried を付ける", async () => {
    replies = [
      json({ ...toolUseResponse({ praises: [] }), stop_reason: "max_tokens" }),
      json(toolUseResponse(goodBody)),
    ];
    const result = await makeWriter().writePraise(input);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.attempts).toBe(2);
      expect(result.notices).toContain("praise_max_tokens_retried");
    }
    expect(requests).toHaveLength(2);
  });

  it("2 回とも上限で切れたら、理由の種類は claude_max_tokens（形の誤りと分ける）", async () => {
    const cut = json({ ...toolUseResponse({ praises: [] }), stop_reason: "max_tokens" });
    replies = [cut, cut];
    const result = await makeWriter().writePraise(input);
    expect(result.ok).toBe(false);
    if (!result.ok && !result.limited) expect(result.failureReason).toBe("claude_max_tokens");
  });

  it("正しい返事なら ok で、attempts は 1、model は AI_MODEL", async () => {
    replies = [json(toolUseResponse(goodBody))];
    const result = await makeWriter().writePraise(input);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.attempts).toBe(1);
      expect(result.output.model).toBe(AI_MODEL);
      expect(result.output.praises).toEqual(goodBody.praises);
    }
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      model: AI_MODEL,
      // claude-sonnet-5-5 は type "tool" を受け付けないので auto。答える前には考えない。
      tool_choice: { type: "auto" },
      thinking: { type: "between_tools" },
    });
  });

  it("thinking の部分が先に付いた返事でも、ツールの答えを読んで ok", async () => {
    const withThinking = toolUseResponse(goodBody);
    withThinking.content = [
      { type: "thinking", thinking: "途中の一言", signature: "sig_test" },
      ...withThinking.content,
    ] as typeof withThinking.content;
    replies = [json(withThinking)];
    const result = await makeWriter().writePraise(input);
    expect(result).toMatchObject({ ok: true, attempts: 1 });
  });

  it("1 回目に無い根拠 ID、2 回目に正しい返事なら ok で attempts 2", async () => {
    replies = [json(toolUseResponse(badEvidenceBody)), json(toolUseResponse(goodBody))];
    const result = await makeWriter().writePraise(input);
    expect(result).toMatchObject({ ok: true, attempts: 2 });
    expect(requests).toHaveLength(2);
    // 作り直しの文に、何が違ったかが入っている。
    expect(JSON.stringify(requests[1])).toContain("ev_not_exist");
  });

  it("2 回とも無い根拠 ID なら失敗", async () => {
    replies = [json(toolUseResponse(badEvidenceBody)), json(toolUseResponse(badEvidenceBody))];
    const result = await makeWriter().writePraise(input);
    expect(result).toMatchObject({ ok: false, attempts: 2 });
    expect(requests).toHaveLength(2);
  });

  it("2 回とも無いイベント ID なら失敗", async () => {
    replies = [json(toolUseResponse(badEventBody)), json(toolUseResponse(badEventBody))];
    const result = await makeWriter().writePraise(input);
    expect(result).toMatchObject({ ok: false, attempts: 2 });
  });

  it("Claude の呼び出しが失敗したとき、中の理由は結果の文に入らない", async () => {
    replies = [
      () => HttpResponse.json({ error: { message: "secret-internal-detail" } }, { status: 500 }),
      () => HttpResponse.json({ error: { message: "secret-internal-detail" } }, { status: 500 }),
    ];
    const result = await makeWriter().writePraise(input);
    expect(result.ok).toBe(false);
    if (!result.ok && !result.limited) {
      expect(result.reason).not.toContain("secret-internal-detail");
    }
  });

  it("ツールを使わない返事は、1 回作り直し、それでもだめなら失敗", async () => {
    replies = [json(textResponse), json(textResponse)];
    const result = await makeWriter().writePraise(input);
    expect(result).toMatchObject({ ok: false, attempts: 2 });
    expect(requests).toHaveLength(2);
  });

  it("欄が欠けた返事は、1 回作り直し、それでもだめなら失敗", async () => {
    const { praises: _praises, ...missing } = goodBody;
    replies = [json(toolUseResponse(missing)), json(toolUseResponse(missing))];
    const result = await makeWriter().writePraise(input);
    expect(result).toMatchObject({ ok: false, attempts: 2 });
  });

  it("欄が欠けた返事のあと、正しい返事なら ok で attempts 2", async () => {
    replies = [json(toolUseResponse({})), json(toolUseResponse(goodBody))];
    const result = await makeWriter().writePraise(input);
    expect(result).toMatchObject({ ok: true, attempts: 2 });
  });

  it("JSON でない返事は、1 回作り直し、それでもだめなら失敗", async () => {
    const broken = () =>
      new HttpResponse("これは JSON ではない", { headers: { "content-type": "application/json" } });
    replies = [broken, broken];
    const result = await makeWriter().writePraise(input);
    expect(result).toMatchObject({ ok: false, attempts: 2 });
    expect(requests).toHaveLength(2);
  });

  it("上限を超えたら、Claude に届かずに失敗", async () => {
    const limiter = createMemoryUsageLimiter({
      now: () => new Date("2026-12-12T00:00:00Z"),
      limitPerDay: 0,
    });
    replies = [json(toolUseResponse(goodBody))];
    const result = await makeWriter(limiter).writePraise(input);
    expect(result).toMatchObject({ ok: false, limited: true, attempts: 0 });
    expect(requests).toHaveLength(0);
  });

  it("作り直しの 1 回も回数に数え、足りなければ作り直さずに失敗", async () => {
    const limiter = createMemoryUsageLimiter({
      now: () => new Date("2026-12-12T00:00:00Z"),
      limitPerDay: 1,
    });
    replies = [json(toolUseResponse(badEvidenceBody)), json(toolUseResponse(goodBody))];
    const result = await makeWriter(limiter).writePraise(input);
    expect(result).toMatchObject({ ok: false, limited: true, attempts: 1 });
    expect(requests).toHaveLength(1);
  });
});

describe("createMemoryUsageLimiter", () => {
  it("1 人 1 日ごとに数え、日が変われば戻る", () => {
    let now = new Date("2026-12-12T00:00:00Z");
    const limiter = createMemoryUsageLimiter({ now: () => now, limitPerDay: 2 });
    expect(limiter.tryConsume("a")).toBe(true);
    expect(limiter.tryConsume("a")).toBe(true);
    expect(limiter.tryConsume("a")).toBe(false);
    expect(limiter.tryConsume("b")).toBe(true);
    now = new Date("2026-12-13T00:00:00Z");
    expect(limiter.tryConsume("a")).toBe(true);
  });

  it("hasRemaining は残りを見るだけで、数えない", () => {
    const limiter = createMemoryUsageLimiter({
      now: () => new Date("2026-12-12T00:00:00Z"),
      limitPerDay: 1,
    });
    expect(limiter.hasRemaining("a")).toBe(true);
    expect(limiter.hasRemaining("a")).toBe(true);
    expect(limiter.tryConsume("a")).toBe(true);
    expect(limiter.hasRemaining("a")).toBe(false);
    expect(limiter.hasRemaining("b")).toBe(true);
  });
});

describe("validatePraiseOutput", () => {
  it("正しいものは model を足して返す", () => {
    const result = validatePraiseOutput(goodBody, input, "m");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.output.model).toBe("m");
  });

  it("無い根拠 ID とイベント ID の両方を問題に挙げる", () => {
    const both = { ...badEvidenceBody, recommendedEvents: badEventBody.recommendedEvents };
    const result = validatePraiseOutput(both, input, "m");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problems.join("\n")).toContain("ev_not_exist");
      expect(result.problems.join("\n")).toContain("evt_not_exist");
    }
  });
});

describe("本物の書き手のつなぎ（キャッシュ・上限・モデル）", () => {
  it("system にキャッシュの印が付き、max_tokens とモデルが決めた値", async () => {
    replies = [json(toolUseResponse(goodBody))];
    await makeWriter().writePraise(input);
    const body = requests[0] as {
      system: Array<{ type: string; cache_control?: { type: string } }>;
      max_tokens: number;
      model: string;
    };
    expect(Array.isArray(body.system)).toBe(true);
    expect(body.system[0]?.cache_control).toEqual({ type: "ephemeral" });
    expect(body.max_tokens).toBe(AI_MAX_TOKENS);
    expect(AI_MAX_TOKENS).toBe(2000);
    expect(DAILY_CALL_LIMIT).toBe(10);
    expect(body.model).toBe("claude-sonnet-5-5");
  });
});

describe("createAnthropicClient", () => {
  it("キーがあれば client を作れる", () => {
    expect(createAnthropicClient({ ANTHROPIC_API_KEY: "sk-test-secret-value" })).toBeDefined();
  });

  it("キーが無い・空だと作れず、エラーの文にキーの値は出ない", () => {
    expect(() => createAnthropicClient({})).toThrow(/ANTHROPIC_API_KEY/);
    expect(() => createAnthropicClient({ ANTHROPIC_API_KEY: "  " })).toThrow(/ANTHROPIC_API_KEY/);
    try {
      createAnthropicClient({ ANTHROPIC_API_KEY: "" });
    } catch (error) {
      expect((error as Error).message).not.toContain("sk-");
    }
  });

  it("client に時間切れ（30 秒）が付く", () => {
    const client = createAnthropicClient({ ANTHROPIC_API_KEY: "sk-test-secret-value" });
    expect((client as unknown as { timeout: number }).timeout).toBe(ANTHROPIC_TIMEOUT_MS);
  });

  it("作った client で偽の Claude に届き、書き手が動く", async () => {
    replies = [json(toolUseResponse(goodBody))];
    const writer = createPraiseWriter({
      client: createAnthropicClient({ ANTHROPIC_API_KEY: "sk-test-secret-value" }),
      limiter: createMemoryUsageLimiter({ now: () => new Date("2026-12-12T00:00:00Z") }),
    });
    const result = await writer.writePraise(input);
    expect(result.ok).toBe(true);
  });
});
