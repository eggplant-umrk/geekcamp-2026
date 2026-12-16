import type { Diagnosis, Event } from "@next-commit/shared";

/** おすすめのイベントが 0 件のときに出す一言。失敗ではないので、エラーの色や言い方にしない。 */
export const NO_RECOMMENDED_EVENTS_MESSAGE = "今回は、おすすめできるイベントがありませんでした。";

/** おすすめのイベントを、候補の中のイベントと組にして返す。候補に無い ID は飛ばす。 */
export function pickRecommendedEvents(
  diagnosis: Pick<Diagnosis, "ai" | "eventCandidates">,
): { event: Event; reason: string }[] {
  const eventById = new Map(diagnosis.eventCandidates.map((event) => [event.id, event]));
  return diagnosis.ai.recommendedEvents.flatMap((recommended) => {
    const event = eventById.get(recommended.eventId);
    return event ? [{ event, reason: recommended.reason }] : [];
  });
}
