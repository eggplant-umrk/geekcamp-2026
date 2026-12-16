import type { DiagnosisDiff } from "@next-commit/shared";

// 「伸びの内訳」と「レベルのものさし」の計算。数えるのは API（コード）。ここは並べ方を決めるだけ。

export const COUNT_LABELS = {
  githubRepos: "リポジトリ",
  githubCommits: "commit",
  articles: "記事",
  eventsAttended: "イベント参加",
} as const;

export type CountKey = keyof typeof COUNT_LABELS;

const ORDER: CountKey[] = ["githubRepos", "githubCommits", "articles", "eventsAttended"];

export interface CountItem {
  key: CountKey;
  label: string;
  value: number;
}

export interface Growth {
  /** 増えたもの（大きな赤い数字で出す）。 */
  gains: CountItem[];
  /** 減ったもの（黒で小さく出す。value は負の数）。 */
  drops: CountItem[];
  /** 全部 0（変わらなかった）。 */
  same: boolean;
}

/** 前回からの数の増減を、増えたもの・減ったものに分ける。0 の項目は入れない。 */
export function growthItems(delta: DiagnosisDiff["countsDelta"]): Growth {
  const items: CountItem[] = ORDER.map((key) => ({
    key,
    label: COUNT_LABELS[key],
    value: delta[key],
  }));
  return {
    gains: items.filter((item) => item.value > 0),
    drops: items.filter((item) => item.value < 0),
    same: items.every((item) => item.value === 0),
  };
}

export const LEVELS = [1, 2, 3, 4, 5] as const;

/**
 * 目盛りの線 4 本（1-2、2-3、3-4、4-5）のうち、赤くするもの。
 * 前回のレベルから今のレベルまで上がったときだけ、その間を赤くする。
 */
export function redSegments(previous: number | null, current: number): boolean[] {
  return [1, 2, 3, 4].map(
    (from) => previous !== null && current > previous && from >= previous && from < current,
  );
}
