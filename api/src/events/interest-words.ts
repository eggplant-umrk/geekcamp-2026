// 質問の選択肢（api/src/questions/questions.ts）を、イベントの題名・タグに当てる語に写す表。
// 選択肢の文は「人と作るハッカソン」「アプリ・スマホ」のように、そのままではタグ（掲示板の
// 「ハッカソン」「学生限定」など）や題名に部分一致しない。表に無い語（自由に書いた興味）は、
// その語のまま比べる。

/** 選択肢 → イベントの題名・タグに当てる語（どれか 1 つが当たれば、その選択肢は 1 つ当たり）。 */
export const INTEREST_WORDS: Readonly<Record<string, readonly string[]>> = {
  // q_interest_area（今、いちばん気になる分野）
  Web: ["Web", "ウェブ", "フロントエンド", "バックエンド"],
  AI: ["AI", "生成AI", "人工知能", "機械学習", "LLM"],
  ゲーム: ["ゲーム", "game"],
  "アプリ・スマホ": ["アプリ", "スマホ", "モバイル", "iOS", "Android"],
  セキュリティ: ["セキュリティ", "CTF", "security"],
  // q_event_style（どんな場なら出てみたいか）
  聞くだけの勉強会: ["勉強会", "LT", "セミナー", "読み会", "技術イベント"],
  手を動かすハンズオン: ["ハンズオン", "もくもく", "ワークショップ"],
  人と作るハッカソン: ["ハッカソン", "hackathon"],
};

/** 興味の語を、イベントに当てる語の並びにする。表に無い語は、その語だけ。 */
export function wordsForInterest(interest: string): readonly string[] {
  return INTEREST_WORDS[interest.trim()] ?? [interest];
}
