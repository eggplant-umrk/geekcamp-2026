import type { Event } from "@next-commit/shared";
import type { EventSource } from "../diagnosis/sources";

/**
 * イベントの保存の口。1 日 1 回のバッチ（connpass の取り込み）が upsertEvents で入れ、
 * 診断が listEvents で読む。
 */
export interface EventStore extends EventSource {
  /**
   * イベントを保存する。同じ source と sourceEventId のものは上書きする。
   * 渡した中に同じものが重なっていたら、あとのものを使う。入れた（上書き含む）件数を返す。
   */
  upsertEvents(events: Event[]): Promise<number>;
}

/** 上書きの相手を決める鍵。 */
export function eventKey(event: Pick<Event, "source" | "sourceEventId">): string {
  return `${event.source}\u0000${event.sourceEventId}`;
}

/** 重なりを除く（あとのものを残す）。最初に出た位置の順を保つ。 */
export function dedupeEvents(events: Event[]): Event[] {
  const byKey = new Map<string, Event>();
  for (const event of events) byKey.set(eventKey(event), event);
  return [...byKey.values()];
}

/** 開始が早い順、同じなら ID 順。メモリと DB で並びをそろえる。 */
export function compareEvents(a: Event, b: Event): number {
  const diff = Date.parse(a.startsAt) - Date.parse(b.startsAt);
  if (diff !== 0) return diff;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** メモリで持つイベントの保存。再起動すると消える。 */
export function createMemoryEventStore(seed: Event[] = []): EventStore {
  const stored = new Map<string, Event>();
  for (const event of seed) stored.set(eventKey(event), event);

  return {
    async upsertEvents(events) {
      const unique = dedupeEvents(events);
      for (const event of unique) stored.set(eventKey(event), event);
      return unique.length;
    },
    async listEvents() {
      return [...stored.values()].sort(compareEvents);
    },
  };
}
