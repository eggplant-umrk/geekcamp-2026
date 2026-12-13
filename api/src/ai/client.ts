import Anthropic from "@anthropic-ai/sdk";

// 本物の Claude の client を作る。キーは引数の env（Workers の env）から読む。process.env は読まない。

export type AnthropicEnv = { ANTHROPIC_API_KEY?: string };

export function createAnthropicClient(env: AnthropicEnv): Anthropic {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    // キーの値は文に入れない。環境変数の名前だけ書く。
    throw new Error("ANTHROPIC_API_KEY が設定されていないので、Claude の client を作れない");
  }
  return new Anthropic({ apiKey, maxRetries: 1 });
}
