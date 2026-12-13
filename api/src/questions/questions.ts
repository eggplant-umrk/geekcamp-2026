// 仮。12/13 のミーティングで決まったら差し替える。
// AI の短い質問。問いはコードで固定し、AI には作らせない。
// 候補 8 つ（docs/meeting/2026-12-13.md）のうち、おすすめ（仮）の 1・2・3・4・8 を入れている。

import type { Question } from "@next-commit/shared";

export const QUESTIONS: readonly Question[] = [
  { id: "q_interest", text: "今、気になっている分野は何ですか", answerType: "text" },
  {
    id: "q_attended_events",
    text: "今までに行った勉強会やイベントはありますか（名前と、だいたいの日）",
    answerType: "text",
  },
  {
    id: "q_best_work",
    text: "いちばん力を入れて作ったものは何ですか（GitHub に無いものでもよい）",
    answerType: "text",
  },
  {
    id: "q_stuck_story",
    text: "作っていて、詰まったことと、どう乗り越えたかを 1 つ教えてください",
    answerType: "text",
  },
  { id: "q_next_month", text: "これから 1 か月で、やってみたいことは何ですか", answerType: "text" },
];
