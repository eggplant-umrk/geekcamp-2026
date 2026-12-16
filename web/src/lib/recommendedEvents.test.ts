import { type Diagnosis, DiagnosisSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import example from "../../../shared/examples/some-activity.json";
import { NO_RECOMMENDED_EVENTS_MESSAGE, pickRecommendedEvents } from "./recommendedEvents";

const diagnosis: Diagnosis = DiagnosisSchema.parse(example);

describe("おすすめのイベント", () => {
  it("おすすめの ID を、候補のイベントと組にして返す", () => {
    const picked = pickRecommendedEvents(diagnosis);
    expect(picked.map(({ event }) => event.id)).toEqual(
      diagnosis.ai.recommendedEvents.map((recommended) => recommended.eventId),
    );
    expect(picked[0]?.reason).toBe(diagnosis.ai.recommendedEvents[0]?.reason);
  });

  it("候補に無い ID は飛ばす", () => {
    const picked = pickRecommendedEvents({
      ...diagnosis,
      ai: { ...diagnosis.ai, recommendedEvents: [{ eventId: "evt_not_exist", reason: "x" }] },
    });
    expect(picked).toEqual([]);
  });

  it("0 件のときの一言は、失敗に見える言い方にしない", () => {
    expect(pickRecommendedEvents({ ...diagnosis, eventCandidates: [] })).toEqual([]);
    expect(NO_RECOMMENDED_EVENTS_MESSAGE).not.toMatch(/失敗|エラー|取れません/);
  });
});
