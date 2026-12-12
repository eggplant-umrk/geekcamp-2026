import { describe, expect, it } from "vitest";
import freshman from "../fixtures/github-freshman.json";
import sophomore from "../fixtures/github-sophomore.json";
import { githubResponseToEvidences } from "./github";

describe("githubResponseToEvidences", () => {
  it("1 年生の見本は 1 件になる", () => {
    const evidences = githubResponseToEvidences(freshman);
    expect(evidences).toHaveLength(1);
    expect(evidences[0]).toMatchObject({ kind: "github_repo", commitCount: 3, hasReadme: false });
  });

  it("2 年生の見本は fork を除いて 4 件になる", () => {
    const evidences = githubResponseToEvidences(sophomore);
    expect(evidences).toHaveLength(4);
    expect(evidences.map((e) => (e.kind === "github_repo" ? e.repoFullName : ""))).not.toContain(
      "example-sophomore/some-library",
    );
  });

  it("ID は ^ev_[a-z0-9_]+$ に合う", () => {
    for (const evidence of githubResponseToEvidences(sophomore)) {
      expect(evidence.id).toMatch(/^ev_[a-z0-9_]+$/);
    }
    expect(githubResponseToEvidences(sophomore)[0]?.id).toBe(
      "ev_github_repo_example_sophomore_todo_app",
    );
  });

  it("pushedAt が無ければ createdAt、history が無ければ commit 0", () => {
    const evidences = githubResponseToEvidences(sophomore);
    const circle = evidences.find((e) => e.title === "circle-site");
    const empty = evidences.find((e) => e.title === "empty-repo");
    expect(circle?.occurredAt).toBe("2026-09-10T08:00:00Z");
    expect(empty?.kind === "github_repo" && empty.commitCount).toBe(0);
  });

  it("同じ入力なら同じ ID になる", () => {
    const first = githubResponseToEvidences(sophomore).map((e) => e.id);
    const second = githubResponseToEvidences(JSON.parse(JSON.stringify(sophomore))).map(
      (e) => e.id,
    );
    expect(second).toEqual(first);
  });

  it("名前が重なったら _2 を付ける", () => {
    const node = freshman.data.user.repositories.nodes[0];
    const response = {
      data: {
        user: {
          login: "x",
          repositories: {
            nodes: [node, { ...node, nameWithOwner: "Example-Freshman/Info-Class-Report1" }],
          },
        },
      },
    };
    const ids = githubResponseToEvidences(response).map((e) => e.id);
    expect(ids[1]).toBe(`${ids[0]}_2`);
  });

  it("壊れた返事は例外になる", () => {
    expect(() => githubResponseToEvidences({})).toThrow();
    expect(() => githubResponseToEvidences({ data: { user: null } })).toThrow();
    expect(() => githubResponseToEvidences(null)).toThrow();
  });
});
