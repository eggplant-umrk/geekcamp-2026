import Anthropic from "@anthropic-ai/sdk";

// 本物の Claude の client を作る。キーは引数の env（Workers の env）から読む。process.env は読まない。

/** Claude の 1 回の呼び出しを待つ時間（ミリ秒）。 */
export const ANTHROPIC_TIMEOUT_MS = 30_000;

export type AnthropicEnv = { ANTHROPIC_API_KEY?: string };

export function createAnthropicClient(env: AnthropicEnv): Anthropic {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    // キーの値は文に入れない。環境変数の名前だけ書く。
    throw new Error("ANTHROPIC_API_KEY が設定されていないので、Claude の client を作れない");
  }
  // SDK の自動の再試行は使わない（0）。再試行は数えずに Claude を呼ぶので、1 日の回数の上限を超えてしまう。
  // 作り直しは praise.ts が、回数を数えてから 1 回だけする。
  return new Anthropic({ apiKey, maxRetries: 0, timeout: ANTHROPIC_TIMEOUT_MS });
}
