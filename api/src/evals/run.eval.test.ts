import { describe, expect, it } from "vitest";
import { createAnthropicClient } from "../ai/client";
import { createMemoryUsageLimiter, createPraiseWriter } from "../ai/praise";
import { buildEvalInput, EVAL_CASES, EVAL_NOW } from "./cases";
import { type CheckName, checkOutput } from "./checks";

// 本物の Claude で、同じ問題を何回か流して、確かめを通るかを数える。
// ANTHROPIC_API_KEY と RUN_EVALS=1 の両方があるときだけ流す。無ければ skip（CI もここ）。
// お金がかかる。流し方は docs/evals/README.md。

/** 同じ問題を流す回数。 */
const RUNS = 5;
const TOOL_CALLS_PER_RUN = 2; // 1 回目と、作り直しの 1 回

type GlobalWithProcess = { process?: { env?: Record<string, string | undefined> } };
const env = (globalThis as GlobalWithProcess).process?.env ?? {};
const hasKey = typeof env.ANTHROPIC_API_KEY === "string" && env.ANTHROPIC_API_KEY.trim() !== "";
const enabled = env.RUN_EVALS === "1" && hasKey;

if (!enabled) {
  // 理由だけ出す。キーの値は出さない。
  const missing = [
    env.RUN_EVALS === "1" ? null : "RUN_EVALS=1 が無い",
    hasKey ? null : "ANTHROPIC_API_KEY が無い",
  ].filter((item) => item !== null);
  console.info(`[evals] skip: ${missing.join("、")}（本物の Claude は呼ばない）`);
}

type RunRow = { caseId: string; run: number; ok: boolean; failed: string; note: string };

describe.skipIf(!enabled)("AI の評価（本物の Claude）", () => {
  it(
    `見本の ${EVAL_CASES.length} 人を ${RUNS} 回ずつ流して、全部通る`,
    async () => {
      const client = createAnthropicClient({ ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY });
      // 評価のために、上限を 5 回 × 2 人（作り直しを含めて）が通る値にする。
      const limiter = createMemoryUsageLimiter({
        now: () => new Date(EVAL_NOW),
        limitPerDay: RUNS * TOOL_CALLS_PER_RUN,
      });
      const writer = createPraiseWriter({ client, limiter });

      const rows: RunRow[] = [];
      const failedCount: Record<CheckName, number> = {
        citedIdsExist: 0,
        hasPraise: 0,
        nextActionsCount: 0,
        japaneseOnly: 0,
      };
      for (const evalCase of EVAL_CASES) {
        const { input } = await buildEvalInput(evalCase);
        for (let run = 1; run <= RUNS; run++) {
          const result = await writer.writePraise(input);
          if (!result.ok) {
            // 書き手の確かめ（形・ID の実在）を通らなかった。ID の実在の落ちとして数える。
            failedCount.citedIdsExist += 1;
            rows.push({
              caseId: evalCase.id,
              run,
              ok: false,
              failed: "writer",
              note: "reason" in result ? result.reason.slice(0, 80) : "回数の上限",
            });
            continue;
          }
          const checked = checkOutput(result.output, input);
          for (const name of checked.failed) failedCount[name] += 1;
          rows.push({
            caseId: evalCase.id,
            run,
            ok: checked.ok,
            failed: checked.failed.join(",") || "-",
            note:
              result.attempts > 1 ? `作り直し ${result.attempts} 回` : checked.details.join(" / "),
          });
        }
      }

      const lines = [
        "| 問い | 回 | 結果 | 落ちた確かめ | 備考 |",
        "| --- | --- | --- | --- | --- |",
        ...rows.map((r) => {
          const result = r.ok ? "通った" : "落ちた";
          return `| ${r.caseId} | ${r.run} | ${result} | ${r.failed} | ${r.note} |`;
        }),
      ];
      for (const evalCase of EVAL_CASES) {
        const mine = rows.filter((r) => r.caseId === evalCase.id);
        const passed = mine.filter((r) => r.ok).length;
        lines.push("", `${evalCase.id}: ${passed} / ${mine.length} 通った`);
      }
      lines.push("", `落ちた確かめの数: ${JSON.stringify(failedCount)}`);
      console.info(`\n[evals] 結果\n${lines.join("\n")}\n`);

      expect(rows.filter((r) => !r.ok)).toEqual([]);
    },
    10 * 60 * 1000,
  );
});
