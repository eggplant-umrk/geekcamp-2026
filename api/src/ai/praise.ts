import type Anthropic from "@anthropic-ai/sdk";
import type { DiagnosisDiff, LevelResult } from "@next-commit/shared";
import { type AiOutput, AiOutputSchema, type Event, type Evidence } from "@next-commit/shared";
import { z } from "zod";
import type { Region } from "../events/region";
import { type FailureReason, safeStatus } from "../failure-log";
import { buildSystemPrompt, buildUserPrompt } from "./prompt";
import { findTextNotices, findTextProblems, type TextNotice } from "./text-checks";

// AI のほめ文を作る。Claude の答えは、形・根拠 ID・イベント ID をコードで確かめてから返す。

/** 使うモデル（ここ 1 か所だけに書く）。 */
export const AI_MODEL = "claude-sonnet-5-5";
/** 出力の上限（トークン）。値は docs/numbers.md と同じにする。 */
export const AI_MAX_TOKENS = 2000;
/** 1 人 1 日の呼び出し回数の上限（仮の値）。作り直しの 1 回も数える。値は docs/numbers.md と同じにする。 */
export const DAILY_CALL_LIMIT = 10;
/** 全員の合計の 1 日の呼び出し回数の上限（仮の値）。値は docs/numbers.md と同じにする。 */
export const GLOBAL_DAILY_CALL_LIMIT = 100;
/**
 * 全員の合計を数える行の userId。Supabase のログインが出す ID（ランダムな UUID）とは重ならない。
 * ai_usage の同じ表に、この ID の行として数える。
 */
export const GLOBAL_USAGE_USER_ID = "00000000-0000-0000-0000-000000000000";
/** 構造化出力に使うツールの名前。 */
export const PRAISE_TOOL_NAME = "submit_praise";

// ---- 回数の上限 ----

export interface UsageLimiter {
  /** 1 回ぶん使えるなら数えて true。上限なら数えずに false。 */
  tryConsume(userId: string): boolean | Promise<boolean>;
  /** 残りがあるかを見るだけ（数えない）。GitHub や DB を使う前の入り口の確かめに使う。 */
  hasRemaining(userId: string): boolean | Promise<boolean>;
}

/**
 * 1 人の上限と、全員の合計の上限を重ねる。
 * 先に 1 人の枠を数え、通ったときだけ全員の枠を数える。
 * 1 人の上限に当たった人の要求は、全員の枠を使わない（連打で全員の枠を減らせない）。
 * 全員の枠が無いときは、1 人の枠を 1 つ使ったうえで false になる（多く数える側に倒す）。
 */
export function withGlobalUsageLimit(perUser: UsageLimiter, global: UsageLimiter): UsageLimiter {
  return {
    async hasRemaining(userId) {
      return (
        (await perUser.hasRemaining(userId)) && (await global.hasRemaining(GLOBAL_USAGE_USER_ID))
      );
    },
    async tryConsume(userId) {
      if (!(await perUser.tryConsume(userId))) return false;
      return await global.tryConsume(GLOBAL_USAGE_USER_ID);
    },
  };
}

/** メモリで持つ上限。1 人 1 日。日付は now（時計の関数）から、日本時間で決める。 */
export function createMemoryUsageLimiter(options: {
  now: () => Date;
  limitPerDay?: number;
}): UsageLimiter {
  const limit = options.limitPerDay ?? DAILY_CALL_LIMIT;
  const used = new Map<string, number>();
  const dayKey = () =>
    new Date(options.now().getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return {
    hasRemaining(userId) {
      return (used.get(`${dayKey()}:${userId}`) ?? 0) < limit;
    },
    tryConsume(userId) {
      const key = `${dayKey()}:${userId}`;
      const count = used.get(key) ?? 0;
      if (count >= limit) return false;
      used.set(key, count + 1);
      return true;
    },
  };
}

// ---- 確かめ ----

/** AI に書かせる部分。model 欄はコードが埋める。 */
export const AiPraiseBodySchema = AiOutputSchema.omit({ model: true });

export type PraiseValidationInput = {
  evidences: Evidence[];
  eventCandidates: Event[];
};

export type PraiseValidation =
  | { ok: true; output: AiOutput; notices: TextNotice[] }
  | { ok: false; problems: string[] };

/**
 * 返ってきたものを Zod で確かめ、根拠 ID とイベント ID の実在もコードで確かめる。
 * 文の中身（ほめる点のレベルの話・JSON の項目名）は弾かず、notices として返す（ログに残すだけ。text-checks.ts）。
 */
export function validatePraiseOutput(
  raw: unknown,
  input: PraiseValidationInput,
  model: string,
): PraiseValidation {
  const parsed = AiPraiseBodySchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      problems: parsed.error.issues.map(
        (issue) => `形が違う（${issue.path.join(".") || "全体"}）: ${issue.message}`,
      ),
    };
  }
  const evidenceIds = new Set(input.evidences.map((evidence) => evidence.id));
  const eventIds = new Set(input.eventCandidates.map((event) => event.id));
  const problems: string[] = [];
  for (const praise of parsed.data.praises) {
    for (const id of praise.evidenceIds) {
      if (!evidenceIds.has(id)) problems.push(`実在しない根拠 ID: ${id}`);
    }
  }
  for (const recommended of parsed.data.recommendedEvents) {
    if (!eventIds.has(recommended.eventId)) {
      problems.push(`実在しないイベント ID: ${recommended.eventId}`);
    }
  }
  problems.push(...findTextProblems(parsed.data));
  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    output: { model, ...parsed.data },
    notices: findTextNotices(parsed.data, input),
  };
}

// ---- 書き手 ----

export type PraiseInput = {
  userId: string;
  evidences: Evidence[];
  level: LevelResult;
  diff: DiagnosisDiff | null;
  eventCandidates: Event[];
  /** 住んでいる地方（答えていなければ null か無し）。AI がおすすめの理由に使う。 */
  homeRegion?: Region | null;
};

export type PraiseResult =
  // notices は、弾かずにログに残すだけのもの（文の中身は入らない。決まった種類だけ）。
  | { ok: true; output: AiOutput; attempts: number; notices?: TextNotice[] }
  // reason は中の文（ログに出さない）。failureReason はログに出してよい、決まった理由の種類。
  | { ok: false; limited?: false; reason: string; failureReason?: string; attempts: number }
  // 1 日の回数の上限に当たった。理由の文ではなく、はっきり分かる結果にする（診断は 429 にする）。
  | { ok: false; limited: true; attempts: number };

export type PraiseWriter = {
  writePraise(input: PraiseInput): Promise<PraiseResult>;
};

/**
 * Claude の呼び出しで投げられたものから、ログに出してよい理由の種類だけを決める。
 * 状態コード（数字）と、時間切れかどうかだけを見る。エラーの文（message）は見ない・残さない。
 */
export function classifyClaudeError(error: unknown): FailureReason {
  const status = safeStatus((error as { status?: unknown } | null)?.status);
  if (status !== null) return `claude_http_${status}`;
  const value = error as { name?: unknown; constructor?: { name?: unknown } } | null;
  // SDK の時間切れ（APIConnectionTimeoutError）は name が "Error" のことがあるので、クラス名も見る。
  const names = `${String(value?.name ?? "")} ${String(value?.constructor?.name ?? "")}`;
  if (/timeout|abort/i.test(names)) return "claude_timeout";
  return "claude_request_failed";
}

/** ツールの入力の JSON Schema。shared の Zod から作る。 */
function buildToolInputSchema(): Anthropic.Messages.Tool.InputSchema {
  const schema = z.toJSONSchema(AiPraiseBodySchema, { target: "draft-2020-12" });
  return { ...schema, type: "object" };
}

/** ツールの入力の形（JSON Schema）。中身は変わらないので、isolate の中で 1 回だけ作って使い回す。 */
let cachedToolInputSchema: Anthropic.Messages.Tool.InputSchema | undefined;
function toolInputSchema(): Anthropic.Messages.Tool.InputSchema {
  cachedToolInputSchema ??= buildToolInputSchema();
  return cachedToolInputSchema;
}

export function createPraiseWriter(options: {
  client: Anthropic;
  model?: string;
  maxTokens?: number;
  limiter: UsageLimiter;
}): PraiseWriter {
  const model = options.model ?? AI_MODEL;
  const maxTokens = options.maxTokens ?? AI_MAX_TOKENS;
  const inputSchema = toolInputSchema();

  /** Claude を 1 回呼んで、ツールの入力（無ければ問題の一覧）を返す。 */
  async function callOnce(
    input: PraiseInput,
    previousProblems?: string[],
  ): Promise<{ raw: unknown } | { problems: string[]; failureReason: FailureReason }> {
    try {
      const response = await options.client.messages.create({
        model,
        max_tokens: maxTokens,
        // 固定の system prompt にキャッシュの印を付ける（プロンプトキャッシュ）。
        system: [
          {
            type: "text",
            text: buildSystemPrompt(),
            cache_control: { type: "ephemeral" },
          },
        ],
        messages: [{ role: "user", content: buildUserPrompt(input, previousProblems) }],
        tools: [
          {
            name: PRAISE_TOOL_NAME,
            description: "ほめる点・足りないところ・次にやること・おすすめイベントを返す。",
            input_schema: inputSchema,
            cache_control: { type: "ephemeral" },
          },
        ],
        // claude-sonnet-5-5 は tool_choice の type "tool"・"any" を受け付けない（400。2026/12/16 に count_tokens で確かめた）。
        // auto にして、ツールで答えることは system prompt で頼む。ツールを使わなかったときは、下で作り直しに回す。
        tool_choice: { type: "auto" },
        // 答える前に考えない（between_tools）。考える分で max_tokens を使い切り、ツールの答えが出なくなるのを防ぐ。
        thinking: { type: "between_tools" },
      });
      // 出力が上限で切れた。ツールの入力が欠けているので使わず、作り直しに回す（ログでは形の誤りと分ける）。
      if (response.stop_reason === "max_tokens") {
        return { problems: ["出力が上限で切れた"], failureReason: "claude_max_tokens" };
      }
      const block = response.content.find(
        (item) => item.type === "tool_use" && item.name === PRAISE_TOOL_NAME,
      );
      if (block?.type !== "tool_use") {
        return {
          problems: ["ツールを使って答えていない"],
          failureReason: "claude_invalid_output",
        };
      }
      return { raw: block.input };
    } catch (error) {
      // 中の文（error の message）は捨てる。理由の種類（状態コード・時間切れ）だけを残す。
      return {
        problems: ["Claude の呼び出しに失敗した"],
        failureReason: classifyClaudeError(error),
      };
    }
  }

  return {
    async writePraise(input) {
      let problems: string[] | undefined;
      let failureReason: FailureReason = "claude_invalid_output";
      // 1 回目が上限で切れて、作り直しで通ったときも、知らせとしてログに残す。
      let cutOff = false;
      // 1 回目と、作り直しの 1 回だけ。
      for (let attempt = 1; attempt <= 2; attempt++) {
        if (!(await options.limiter.tryConsume(input.userId))) {
          return { ok: false, limited: true, attempts: attempt - 1 };
        }
        const result = await callOnce(input, problems);
        if ("raw" in result) {
          const checked = validatePraiseOutput(result.raw, input, model);
          if (checked.ok) {
            return {
              ok: true,
              output: checked.output,
              attempts: attempt,
              notices: cutOff ? [...checked.notices, "praise_max_tokens_retried"] : checked.notices,
            };
          }
          problems = checked.problems;
          failureReason = "claude_invalid_output";
        } else {
          problems = result.problems;
          failureReason = result.failureReason;
          if (result.failureReason === "claude_max_tokens") cutOff = true;
        }
      }
      return { ok: false, reason: (problems ?? []).join(" / "), failureReason, attempts: 2 };
    },
  };
}
