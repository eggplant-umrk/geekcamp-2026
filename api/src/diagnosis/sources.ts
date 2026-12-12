import type { Event } from "@next-commit/shared";
import { connpassToEvents } from "../events/connpass";
import connpassFixture from "../fixtures/connpass-events.json";
import freshmanFixture from "../fixtures/github-freshman.json";
import sophomoreFixture from "../fixtures/github-sophomore.json";
import qiitaFixture from "../fixtures/qiita-items.json";
import zennFixture from "../fixtures/zenn-articles.json";

// 外のデータを取る口。診断の流れ（runner）はここだけを見る。
// 今夜の実装は見本の JSON を返すものだけ。
// 本物の取得（GitHub GraphQL・Zenn・Qiita・保存したイベント）は後で作って、同じ口に差し替える。

/** 外のサービスの返事そのまま（形の確かめは evidence・articles の関数がする）。 */
export interface ActivityResponses {
  github: unknown;
  zenn: unknown;
  qiita: unknown;
}

/** githubLogin から、GitHub・Zenn・Qiita の返事を返す口。 */
export interface ActivitySource {
  fetchActivity(githubLogin: string): Promise<ActivityResponses>;
}

/** 保存したイベントの一覧を返す口（1 日 1 回のバッチで保存したもの）。 */
export interface EventSource {
  listEvents(): Promise<Event[]>;
}

/** 知らない login のときの、空の返事。 */
function emptyActivity(githubLogin: string): ActivityResponses {
  return {
    github: { data: { user: { login: githubLogin, repositories: { nodes: [] } } } },
    zenn: { articles: [] },
    qiita: [],
  };
}

/**
 * 見本の JSON を返す取得。
 * login が見本の login と同じならその見本、知らない login は空の返事。
 * Zenn・Qiita は 2 年生の見本の login にだけ付ける。
 */
export function createFixtureActivitySource(): ActivitySource {
  return {
    async fetchActivity(githubLogin) {
      if (githubLogin === freshmanFixture.data.user.login) {
        return { github: freshmanFixture, zenn: { articles: [] }, qiita: [] };
      }
      if (githubLogin === sophomoreFixture.data.user.login) {
        return { github: sophomoreFixture, zenn: zennFixture, qiita: qiitaFixture };
      }
      return emptyActivity(githubLogin);
    },
  };
}

/** 見本の connpass の返事から作ったイベントを返す。fetchedAt は取った日時として入れる。 */
export function createFixtureEventSource(options: { fetchedAt: string }): EventSource {
  return {
    async listEvents() {
      return connpassToEvents(connpassFixture, options.fetchedAt);
    },
  };
}

/** 見本の login（テストや画面の確認で使う）。 */
export const FIXTURE_LOGINS = {
  freshman: freshmanFixture.data.user.login,
  sophomore: sophomoreFixture.data.user.login,
} as const;
