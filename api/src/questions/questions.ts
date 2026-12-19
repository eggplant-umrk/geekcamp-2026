// 2026/12/13 に Q24 の A で決定（docs/questions-for-user.md）。
// AI の短い質問。問いはコードで固定し、AI には作らせない。

import type { Question } from "@next-commit/shared";

export const QUESTIONS: readonly Question[] = [
  {
    id: "q_interest_area",
    text: "今、いちばん気になる分野は何ですか",
    answerType: "choice",
    choices: ["Web", "AI", "ゲーム", "アプリ・スマホ", "セキュリティ", "まだ決めていない"],
  },
  {
    id: "q_learn_style",
    text: "新しいことは、どうやって学ぶことが多いですか",
    answerType: "choice",
    choices: ["授業", "本・ネットの記事", "動画", "人に教わる", "まず作ってみる"],
  },
  {
    id: "q_best_work",
    text: "いちばん力を入れて作ったものは何ですか（GitHub に無くてもよい。一言で）",
    answerType: "text",
  },
  {
    id: "q_event_style",
    text: "どんな場なら出てみたいですか",
    answerType: "choice",
    choices: ["聞くだけの勉強会", "手を動かすハンズオン", "人と作るハッカソン", "まだ分からない"],
  },
  {
    id: "q_next_month",
    text: "これから 1 か月で、やってみたいことは何ですか（一言で）",
    answerType: "text",
  },
  {
    id: "q_events_count",
    text: "これまでに出た勉強会・ハッカソンなどのイベントは、何回くらいですか",
    answerType: "choice",
    choices: ["0 回", "1〜2 回", "3〜5 回", "6 回以上"],
  },
  {
    id: "q_articles_count",
    text: "書いた記事（Zenn・Qiita・ブログなど）は、何本くらいですか",
    answerType: "choice",
    choices: ["0 本", "1〜2 本", "3〜5 本", "6 本以上"],
  },
  // 2026/12/19 に足した（梅澤の案）。近いイベントと交通費が出るイベントを上に出すのに使う。根拠にはしない。
  {
    id: "q_home_region",
    text: "住んでいるのはどの地方ですか",
    answerType: "choice",
    choices: ["北海道", "東北", "関東", "中部", "近畿", "中国", "四国", "九州沖縄", "答えない"],
  },
];
