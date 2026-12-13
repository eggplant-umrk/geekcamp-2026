import type { Evidence } from "@next-commit/shared";
import { qiitaToEvidences, zennToEvidences } from "../articles/articles";
import qiitaFixture from "../fixtures/qiita-items.json";
import zennFixture from "../fixtures/zenn-articles.json";
import { type IngestRunLog, jstDay } from "./connpass";

// Zenn・Qiita の記事の毎日の取り込み。Cloudflare の Cron Triggers から呼ぶ。
// 今は見本の JSON を返す偽の取得だけで、本物の Zenn・Qiita には問い合わせない（fetch は呼ばない）。
// 取るのは新しい順の 1 ページ目だけ（Q15）。2 ページ目は要求しない。

/** リクエストの間をあける時間（ミリ秒）。 */
export const ARTICLE_REQUEST_INTERVAL_MS = 2_000;

/** 1 回の実行で出してよいリクエストの上限。 */
export const MAX_ARTICLE_REQUESTS_PER_RUN = 20;

/** Qiita で 1 ページに取る件数。 */
export const QIITA_PER_PAGE = 100;

export type ArticleSite = "zenn" | "qiita";

/** Zenn の記事一覧（新しい順の 1 ページ目）の URL。 */
export function zennArticlesUrl(username: string): string {
  return `https://zenn.dev/api/articles?username=${encodeURIComponent(username)}&order=latest`;
}

/** Qiita の記事一覧（1 ページ目）の URL。 */
export function qiitaItemsUrl(username: string): string {
  return `https://qiita.com/api/v2/users/${encodeURIComponent(username)}/items?page=1&per_page=${QIITA_PER_PAGE}`;
}

/** 利用者名から、新しい順の 1 ページ目だけを返す口。返事は形を確かめずそのまま返す。 */
export interface ArticleFetcher {
  fetchZennLatest(username: string): Promise<unknown>;
  fetchQiitaLatest(username: string): Promise<unknown>;
}

/** 見本の JSON を返す偽の取得。利用者名は見ない。 */
export function createFixtureArticleFetcher(): ArticleFetcher {
  return {
    async fetchZennLatest() {
      return zennFixture;
    },
    async fetchQiitaLatest() {
      return qiitaFixture;
    },
  };
}

/** 取り込む相手。登録した利用者の Zenn・Qiita の名前（無いほうは取らない）。 */
export interface ArticleTarget {
  userId: string;
  zennUsername?: string;
  qiitaUsername?: string;
}

/** 取り込む利用者の一覧の口。 */
export interface ArticleTargetSource {
  listTargets(): Promise<ArticleTarget[]>;
}

/** メモリで持つ利用者の一覧。再起動すると消える。 */
export function createMemoryArticleTargetSource(seed: ArticleTarget[] = []): ArticleTargetSource {
  return {
    async listTargets() {
      return [...seed];
    },
  };
}

/** 記事（根拠）の保存の口。 */
export interface ArticleStore {
  /** 利用者・サイトごとの記事を、渡した分（最新の 1 ページ分）で置き換える。入れた件数を返す。 */
  replaceArticles(userId: string, site: ArticleSite, articles: Evidence[]): Promise<number>;
  listArticles(userId: string): Promise<Evidence[]>;
}

/** メモリで持つ記事の保存。再起動すると消える。 */
export function createMemoryArticleStore(): ArticleStore {
  const stored = new Map<string, Evidence[]>();
  const key = (userId: string, site: ArticleSite) => `${userId}\u0000${site}`;
  return {
    async replaceArticles(userId, site, articles) {
      // 同じ ID が重なっていたら、あとのものを使う。
      const byId = new Map<string, Evidence>();
      for (const article of articles) byId.set(article.id, article);
      const unique = [...byId.values()];
      stored.set(key(userId, site), unique);
      return unique.length;
    },
    async listArticles(userId) {
      const zenn = stored.get(key(userId, "zenn")) ?? [];
      const qiita = stored.get(key(userId, "qiita")) ?? [];
      return [...zenn, ...qiita];
    },
  };
}

export interface ArticleIngestDeps {
  fetcher: ArticleFetcher;
  store: ArticleStore;
  targets: ArticleTargetSource;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  runLog: IngestRunLog;
}

export interface ArticleIngestResult {
  status: "done" | "skipped";
  /** 出したリクエストの数。 */
  requests: number;
  /** ArticleStore に保存した件数。 */
  saved: number;
  /** 壊れていて飛ばした返事の数。 */
  failed: number;
}

/**
 * 記事の取り込みを 1 回走らせる。
 * 日本時間で今日もう走っていたら、何も取らずに skipped を返す。
 * リクエストの間は ARTICLE_REQUEST_INTERVAL_MS 待つ（1 回目の前は待たない）。
 * 壊れた返事は failed に数えて、ほかは続ける（その利用者の前の記事は残す）。
 */
export async function runArticleIngest(deps: ArticleIngestDeps): Promise<ArticleIngestResult> {
  const today = jstDay(deps.now());
  if ((await deps.runLog.getLastRunDay()) === today) {
    return { status: "skipped", requests: 0, saved: 0, failed: 0 };
  }

  const jobs: { userId: string; site: ArticleSite; username: string }[] = [];
  for (const target of await deps.targets.listTargets()) {
    if (target.zennUsername) {
      jobs.push({ userId: target.userId, site: "zenn", username: target.zennUsername });
    }
    if (target.qiitaUsername) {
      jobs.push({ userId: target.userId, site: "qiita", username: target.qiitaUsername });
    }
  }

  let requests = 0;
  let saved = 0;
  let failed = 0;

  for (const job of jobs) {
    if (requests >= MAX_ARTICLE_REQUESTS_PER_RUN) break;
    if (requests > 0) await deps.sleep(ARTICLE_REQUEST_INTERVAL_MS);
    requests += 1;

    let articles: Evidence[];
    try {
      if (job.site === "zenn") {
        articles = zennToEvidences(await deps.fetcher.fetchZennLatest(job.username));
      } else {
        articles = qiitaToEvidences(await deps.fetcher.fetchQiitaLatest(job.username));
      }
    } catch {
      failed += 1;
      continue;
    }
    saved += await deps.store.replaceArticles(job.userId, job.site, articles);
  }

  await deps.runLog.setLastRunDay(today);
  return { status: "done", requests, saved, failed };
}
