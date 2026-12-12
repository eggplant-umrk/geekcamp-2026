import type { Evidence } from "@next-commit/shared";
import { EvidenceSchema } from "@next-commit/shared";
import { z } from "zod";

// GitHub GraphQL の返事の形。shared/ の形ではないので、api/ の中だけで使う。
const RepositoryNodeSchema = z.object({
  name: z.string().min(1),
  nameWithOwner: z.string().regex(/^[^/\s]+\/[^/\s]+$/),
  url: z.url(),
  createdAt: z.string().min(1),
  pushedAt: z.string().min(1).nullable().optional(),
  isFork: z.boolean(),
  languages: z.object({ nodes: z.array(z.object({ name: z.string().min(1) })) }),
  defaultBranchRef: z
    .object({ target: z.object({ history: z.object({ totalCount: z.int().min(0) }) }) })
    .nullable(),
  readme: z.object({ id: z.string() }).nullable(),
});

const GithubResponseSchema = z.object({
  data: z.object({
    user: z.object({
      login: z.string().min(1),
      repositories: z.object({ nodes: z.array(RepositoryNodeSchema) }),
    }),
  }),
});

/** nameWithOwner から、毎回同じになる根拠 ID のもとを作る。 */
function idBase(nameWithOwner: string): string {
  return `ev_github_repo_${nameWithOwner.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
}

/**
 * GitHub GraphQL の返事を、根拠（github_repo）の配列にする。
 * fork は除く。形が壊れていれば例外を投げる。
 */
export function githubResponseToEvidences(response: unknown): Evidence[] {
  const parsed = GithubResponseSchema.parse(response);
  const used = new Map<string, number>();
  const evidences: Evidence[] = [];

  for (const repo of parsed.data.user.repositories.nodes) {
    if (repo.isFork) continue;

    // 同じ ID になりそうなときは、2 個目から _2, _3 を付ける。
    const base = idBase(repo.nameWithOwner);
    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    const id = count === 1 ? base : `${base}_${count}`;

    evidences.push(
      EvidenceSchema.parse({
        id,
        kind: "github_repo",
        title: repo.name,
        occurredAt: repo.pushedAt ?? repo.createdAt,
        repoFullName: repo.nameWithOwner,
        url: repo.url,
        commitCount: repo.defaultBranchRef?.target.history.totalCount ?? 0,
        languages: repo.languages.nodes.map((language) => language.name),
        hasReadme: repo.readme !== null,
      }),
    );
  }
  return evidences;
}
