import type { Event } from "@next-commit/shared";
import type { PraiseInput } from "../ai/praise";
import { qiitaToEvidences, zennToEvidences } from "../articles/articles";
import {
  createFixtureActivitySource,
  createFixtureEventSource,
  FIXTURE_LOGINS,
} from "../diagnosis/sources";
import { pickEventCandidates } from "../events/pick";
import { githubResponseToEvidences } from "../evidence/github";
import { computeDiff, computeLevel, countActivity } from "../level/level";

// 評価（Evals）の問い。見本の 2 人。
// 入力は、診断の流れ（diagnosis/runner.ts）と同じ関数で作る。同じ形のものを AI に渡す。

/** 評価の「今」。決まった日時にして、イベントの絞り込みを毎回同じにする。 */
export const EVAL_NOW = "2026-12-12T12:00:00+09:00";

export type EvalCase = {
  id: string;
  /** 見本の GitHub login。 */
  login: string;
  /** 評価用の利用者 ID（回数の上限を人ごとに数えるための印。本物の利用者ではない）。 */
  userId: string;
  interests: string[];
  /** 期待すること（checks.ts の確かめと同じ決まり）。 */
  expect: {
    minPraises: number;
    minNextActions: number;
    maxNextActions: number;
    /** 引用した根拠 ID がすべて実在すること。 */
    citedIdsExist: true;
    /** 出力が日本語だけ（英字は主にならない）。 */
    japaneseOnly: true;
  };
};

const EXPECT: EvalCase["expect"] = {
  minPraises: 1,
  minNextActions: 1,
  maxNextActions: 3,
  citedIdsExist: true,
  japaneseOnly: true,
};

export const EVAL_CASES: readonly EvalCase[] = [
  {
    id: "freshman",
    login: FIXTURE_LOGINS.freshman,
    userId: "00000000-0000-4000-8000-0000000000e1",
    interests: ["Web", "初心者"],
    expect: EXPECT,
  },
  {
    id: "sophomore",
    login: FIXTURE_LOGINS.sophomore,
    userId: "00000000-0000-4000-8000-0000000000e2",
    interests: ["TypeScript", "AI"],
    expect: EXPECT,
  },
];

/** 問いから、AI に渡す入力を作る。数える・レベル・絞り込みはコードの関数。 */
export async function buildEvalInput(
  evalCase: EvalCase,
): Promise<{ input: PraiseInput; allEvents: Event[] }> {
  const activity = createFixtureActivitySource();
  const events = createFixtureEventSource({ fetchedAt: EVAL_NOW });
  const responses = await activity.fetchActivity(evalCase.login);
  const evidences = [
    ...githubResponseToEvidences(responses.github),
    ...zennToEvidences(responses.zenn),
    ...qiitaToEvidences(responses.qiita),
  ];
  const level = computeLevel(countActivity(evidences));
  // 初めての診断（前回なし）として流す。
  const diff = computeDiff({ level, evidences }, null);
  const allEvents = await events.listEvents();
  const eventCandidates = pickEventCandidates(allEvents, {
    level: level.level,
    interests: evalCase.interests,
    now: EVAL_NOW,
  });
  return {
    input: { userId: evalCase.userId, evidences, level, diff, eventCandidates },
    allEvents,
  };
}
