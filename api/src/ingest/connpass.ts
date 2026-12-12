import type { Event } from "@next-commit/shared";
import { connpassToEvents } from "../events/connpass";
import connpassFixture from "../fixtures/connpass-events.json";
import type { EventStore } from "../store/events";

// connpass の毎日の取り込み。Cloudflare の Cron Triggers から呼ぶ。
// 今は見本の JSON を返す偽の取得だけで、本物の connpass には問い合わせない。

/** connpass へのリクエストの間をあける時間（ミリ秒）。12 秒以上。 */
export const REQUEST_INTERVAL_MS = 12_000;

/** 1 回の実行で出してよいリクエストの上限。 */
export const MAX_REQUESTS_PER_RUN = 5;

/** 1 ページで取る件数。 */
export const PAGE_SIZE = 100;

/** 取るキーワードの初期の一覧。 */
export const DEFAULT_KEYWORDS: readonly string[] = ["Python", "React"];

/** connpass のイベント検索を 1 ページ取る口。返事は形を確かめずそのまま返す。 */
export interface ConnpassFetcher {
  fetchPage(query: { keyword: string; start: number; count: number }): Promise<unknown>;
}

/** 前回の実行日（日本時間の YYYY-MM-DD）を覚える口。 */
export interface IngestRunLog {
  getLastRunDay(): Promise<string | null>;
  setLastRunDay(day: string): Promise<void>;
}

export interface IngestDeps {
  fetcher: ConnpassFetcher;
  store: EventStore;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  runLog: IngestRunLog;
  keywords: readonly string[];
}

export interface IngestResult {
  status: "done" | "skipped";
  /** 出したリクエストの数。 */
  requests: number;
  /** EventStore に保存した件数。 */
  saved: number;
  /** 壊れていて飛ばしたページの数。 */
  failed: number;
}

/** 日本時間の日付（YYYY-MM-DD）。UTC 15:00 で変わる。 */
export function jstDay(date: Date): string {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** メモリで持つ前回の実行日。再起動すると消える。 */
export function createMemoryIngestRunLog(): IngestRunLog {
  let lastRunDay: string | null = null;
  return {
    async getLastRunDay() {
      return lastRunDay;
    },
    async setLastRunDay(day) {
      lastRunDay = day;
    },
  };
}

/** 見本の JSON を返す偽の取得。キーワードやページは見ない。 */
export function createFixtureConnpassFetcher(): ConnpassFetcher {
  return {
    async fetchPage() {
      return connpassFixture;
    },
  };
}

/**
 * connpass の取り込みを 1 回走らせる。
 * 日本時間で今日もう走っていたら、何も取らずに skipped を返す。
 * リクエストの間は REQUEST_INTERVAL_MS 待つ（1 回目の前は待たない）。
 * 壊れたページは failed に数えて、ほかは続ける。
 */
export async function runConnpassIngest(deps: IngestDeps): Promise<IngestResult> {
  const today = jstDay(deps.now());
  if ((await deps.runLog.getLastRunDay()) === today) {
    return { status: "skipped", requests: 0, saved: 0, failed: 0 };
  }

  let requests = 0;
  let saved = 0;
  let failed = 0;

  for (const keyword of deps.keywords) {
    if (requests >= MAX_REQUESTS_PER_RUN) break;
    if (requests > 0) await deps.sleep(REQUEST_INTERVAL_MS);
    requests += 1;

    let events: Event[];
    try {
      const response = await deps.fetcher.fetchPage({ keyword, start: 1, count: PAGE_SIZE });
      events = connpassToEvents(response, deps.now().toISOString());
    } catch {
      failed += 1;
      continue;
    }
    saved += await deps.store.upsertEvents(events);
  }

  await deps.runLog.setLastRunDay(today);
  return { status: "done", requests, saved, failed };
}
