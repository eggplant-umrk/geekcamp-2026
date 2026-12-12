import { describe, expect, it } from "vitest";
import { qiitaToEvidences, zennToEvidences } from "../../articles/articles";
import { githubResponseToEvidences } from "../../evidence/github";
import githubReal from "./github-user.json";
import qiitaReal from "./qiita-items.json";
import zennReal from "./zenn-articles.json";

// 外のサービスの本物の返事（個人の情報は置き換え済み）を、今の取り込みの関数にそのまま通して確かめる。
// 期待の値は元の JSON から取る。代表の 1 件だけ、値を直に書く。

const ID_PATTERN = /^ev_[a-z0-9_]+$/;

describe("GitHub の本物の返事", () => {
  const nodes = githubReal.data.user.repositories.nodes;
  const kept = nodes.filter((node) => !node.isFork);
  const evidences = githubResponseToEvidences(githubReal);

  it("通る。fork を除いた数になる", () => {
    expect(nodes).toHaveLength(11);
    expect(kept).toHaveLength(9);
    expect(evidences).toHaveLength(kept.length);
  });

  it("fork は根拠に入らない", () => {
    const names = evidences.map((e) => e.title);
    for (const node of nodes.filter((n) => n.isFork)) {
      expect(names).not.toContain(node.name);
    }
  });

  it("ID は形に合い、重ならない", () => {
    const ids = evidences.map((e) => e.id);
    for (const id of ids) expect(id).toMatch(ID_PATTERN);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("代表の 1 件（biyoushi-kakomon）の値が直に合う", () => {
    expect(evidences[0]).toEqual({
      id: "ev_github_repo_eggplant_umrk_biyoushi_kakomon",
      kind: "github_repo",
      title: "biyoushi-kakomon",
      occurredAt: "2026-12-11T08:59:48Z",
      repoFullName: "eggplant-umrk/biyoushi-kakomon",
      url: "https://github.com/eggplant-umrk/biyoushi-kakomon",
      commitCount: 34,
      languages: ["TypeScript", "CSS", "Python", "Shell", "HTML"],
      hasReadme: true,
    });
  });

  it("全件で、日時・URL・commit の数・言語・README の有無が元の返事と合う", () => {
    evidences.forEach((evidence, index) => {
      const node = kept[index];
      expect(node).toBeDefined();
      if (!node) return;
      expect(evidence.kind).toBe("github_repo");
      if (evidence.kind !== "github_repo") return;
      expect(evidence.title).toBe(node.name);
      expect(evidence.repoFullName).toBe(node.nameWithOwner);
      expect(evidence.url).toBe(node.url);
      expect(evidence.occurredAt).toBe(node.pushedAt);
      expect(evidence.commitCount).toBe(node.defaultBranchRef.target.history.totalCount);
      expect(evidence.languages).toEqual(node.languages.nodes.map((l) => l.name));
      expect(evidence.hasReadme).toBe(node.readme !== null);
    });
  });

  it("README が無い fork は除かれるので、README 無しの根拠は出ない", () => {
    // 本物の返事で README が無いのは fork の core だけ。
    expect(nodes.filter((n) => n.readme === null).map((n) => n.name)).toEqual(["core"]);
    expect(evidences.every((e) => e.kind === "github_repo" && e.hasReadme)).toBe(true);
  });
});

describe("Zenn の本物の返事", () => {
  const articles = zennReal.articles;
  const evidences = zennToEvidences(zennReal);

  it("通る。記事の数と同じ件数になる", () => {
    expect(articles).toHaveLength(5);
    expect(evidences).toHaveLength(articles.length);
  });

  it("ID は形に合い、重ならない", () => {
    const ids = evidences.map((e) => e.id);
    for (const id of ids) expect(id).toMatch(ID_PATTERN);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("代表の 1 件の値が直に合う", () => {
    expect(evidences[1]).toEqual({
      id: "ev_zenn_d403b90b3d9cc0",
      kind: "article",
      site: "zenn",
      title: "見本の記事 2",
      occurredAt: "2024-07-04T14:34:43.333+09:00",
      url: "https://zenn.dev/example-user/articles/d403b90b3d9cc0",
      likeCount: 3037,
    });
  });

  it("全件で、日時・URL・いいねの数が元の返事と合う", () => {
    evidences.forEach((evidence, index) => {
      const article = articles[index];
      expect(article).toBeDefined();
      expect(evidence.kind).toBe("article");
      if (!article || evidence.kind !== "article") return;
      expect(evidence.site).toBe("zenn");
      expect(evidence.title).toBe(article.title);
      expect(evidence.occurredAt).toBe(article.published_at);
      expect(evidence.url).toBe(`https://zenn.dev${article.path}`);
      expect(evidence.likeCount).toBe(article.liked_count);
    });
  });

  it("本物の返事には next_page があるが、関数は 1 ページ目だけを扱う", () => {
    // 次のページがあることは、関数の外（取得の側）で扱う話。ここでは事実として残す。
    expect(zennReal.next_page).toBe(2);
  });
});

describe("Qiita の本物の返事", () => {
  const items = qiitaReal;
  const evidences = qiitaToEvidences(qiitaReal);

  it("通る。記事の数と同じ件数になる", () => {
    expect(items).toHaveLength(5);
    expect(evidences).toHaveLength(items.length);
  });

  it("ID は形に合い、重ならない", () => {
    const ids = evidences.map((e) => e.id);
    for (const id of ids) expect(id).toMatch(ID_PATTERN);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("代表の 1 件の値が直に合う", () => {
    expect(evidences[1]).toEqual({
      id: "ev_qiita_e90a8fade4ff8de2f2e5",
      kind: "article",
      site: "qiita",
      title: "見本の記事 2",
      occurredAt: "2026-10-31T16:17:19+09:00",
      url: "https://qiita.com/example-user/items/e90a8fade4ff8de2f2e5",
      likeCount: 142,
    });
  });

  it("全件で、日時・URL・いいねの数が元の返事と合う", () => {
    evidences.forEach((evidence, index) => {
      const item = items[index];
      expect(item).toBeDefined();
      expect(evidence.kind).toBe("article");
      if (!item || evidence.kind !== "article") return;
      expect(evidence.site).toBe("qiita");
      expect(evidence.title).toBe(item.title);
      expect(evidence.occurredAt).toBe(item.created_at);
      expect(evidence.url).toBe(item.url);
      expect(evidence.likeCount).toBe(item.likes_count);
    });
  });
});
