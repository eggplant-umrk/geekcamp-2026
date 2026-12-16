import type { Event } from "@next-commit/shared";
import { type BoardSkipCounts, boardToEvents } from "../events/challenge-board";
import type { EventStore } from "../store/events";
import { type IngestResult, type IngestRunLog, jstDay } from "./connpass";

// チャレンジ掲示板の公開 JSON の毎日の取り込み。Cloudflare の Cron Triggers から呼ぶ（1 日 1 回）。
// 流れは connpass と同じ：取る → 変える → 保存（upsert）→ 前回の実行日を記録（ingest_runs）。
// 利用者の操作では読まない。

/** 取得元の URL の既定。環境変数 CHALLENGE_BOARD_EVENTS_URL で変えられる（秘密ではない）。 */
export const DEFAULT_BOARD_URL = "https://challenge-board-friends.vercel.app/items.json";

/** 返事の大きさの上限（文字数。値は docs/numbers.md）。 */
export const MAX_BOARD_RESPONSE_CHARS = 2_000_000;

/** 時間切れ（ミリ秒。値は docs/numbers.md）。 */
export const BOARD_TIMEOUT_MS = 10_000;

/** 前回の実行日の記録に使う source の名前。 */
export const BOARD_SOURCE = "challenge_board";

/** 掲示板の JSON を取る口。返事は形を確かめずそのまま返す。 */
export interface BoardFetcher {
  fetchItems(): Promise<unknown>;
}

/** 使う fetch の最小の形（api/ では DOM の型が見えないので、自分で書く）。 */
export type BoardFetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; signal?: unknown },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

/** 分かる理由のエラー。 */
export class BoardFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BoardFetchError";
  }
}

/** 掲示板の JSON を fetch で取る本物の取得。時間切れと大きさの上限つき。 */
export function createBoardFetcher(
  options: { url?: string; fetch?: BoardFetchLike; timeoutMs?: number; maxChars?: number } = {},
): BoardFetcher {
  const url = options.url?.trim() || DEFAULT_BOARD_URL;
  return {
    async fetchItems() {
      const fetchFn = options.fetch ?? (globalThis as unknown as { fetch?: BoardFetchLike }).fetch;
      if (!fetchFn) throw new BoardFetchError("fetch が使えません");
      const g = globalThis as unknown as {
        AbortController: new () => { signal: unknown; abort(): void };
        setTimeout: (cb: () => void, ms: number) => unknown;
        clearTimeout: (id: unknown) => void;
      };
      const controller = new g.AbortController();
      const timer = g.setTimeout(() => controller.abort(), options.timeoutMs ?? BOARD_TIMEOUT_MS);
      try {
        let response: Awaited<ReturnType<BoardFetchLike>>;
        try {
          response = await fetchFn(url, {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: controller.signal,
          });
        } catch {
          throw new BoardFetchError("掲示板に接続できませんでした（時間切れを含む）");
        }
        if (!response.ok)
          throw new BoardFetchError(`掲示板が HTTP ${response.status} を返しました`);
        let text: string;
        try {
          text = await response.text();
        } catch {
          throw new BoardFetchError("掲示板の返事を読めませんでした（時間切れを含む）");
        }
        if (text.length > (options.maxChars ?? MAX_BOARD_RESPONSE_CHARS)) {
          throw new BoardFetchError("掲示板の返事が大きすぎます");
        }
        try {
          return JSON.parse(text) as unknown;
        } catch {
          throw new BoardFetchError("掲示板の返事が JSON ではありません");
        }
      } finally {
        g.clearTimeout(timer);
      }
    },
  };
}

export interface BoardIngestDeps {
  fetcher: BoardFetcher;
  store: EventStore;
  now: () => Date;
  runLog: IngestRunLog;
  /** 保存する件数の上限。省略は MAX_BOARD_EVENTS。 */
  max?: number;
}

export interface BoardIngestResult extends IngestResult {
  /** items の件数。 */
  total: number;
  /** 飛ばした件の理由ごとの数。 */
  skipped: BoardSkipCounts;
  /** 上限で落とした件数。 */
  truncated: number;
}

/**
 * 掲示板の取り込みを 1 回走らせる。日本時間で今日もう走っていたら、何も取らずに skipped。
 * 最上位の形が違う・取れないときは例外を投げる（DB は変えない。前回の実行日も記録しない）。
 * failed には、形が合わず飛ばした件数を入れる。
 */
export async function runBoardIngest(deps: BoardIngestDeps): Promise<BoardIngestResult> {
  const today = jstDay(deps.now());
  const empty: BoardSkipCounts = {
    invalid: 0,
    kind: 0,
    noUrl: 0,
    badUrl: 0,
    offTopic: 0,
    deadlinePassed: 0,
    noStart: 0,
    ended: 0,
    duplicate: 0,
  };
  if ((await deps.runLog.getLastRunDay()) === today) {
    return {
      status: "skipped",
      requests: 0,
      saved: 0,
      failed: 0,
      total: 0,
      skipped: empty,
      truncated: 0,
    };
  }
  const response = await deps.fetcher.fetchItems();
  const converted = boardToEvents(
    response,
    deps.now().toISOString(),
    deps.max === undefined ? {} : { max: deps.max },
  );
  const events: Event[] = converted.events;
  const saved = await deps.store.upsertEvents(events);
  await deps.runLog.setLastRunDay(today);
  return {
    status: "done",
    requests: 1,
    saved,
    failed: converted.skipped.invalid,
    total: converted.total,
    skipped: converted.skipped,
    truncated: converted.truncated,
  };
}
