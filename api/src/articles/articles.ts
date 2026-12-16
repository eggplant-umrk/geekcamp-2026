import type { Evidence } from "@next-commit/shared";
import { EvidenceSchema } from "@next-commit/shared";
import { z } from "zod";

// Zenn の記事一覧の返事の形。shared/ の形ではないので、api/ の中だけで使う。
const ZennResponseSchema = z.object({
  articles: z.array(
    z.object({
      slug: z.string().min(1),
      title: z.string().min(1),
      // zenn.dev の後ろにつなぐので、「/」で始まり、次が英数字のものだけ（「/」で始まらないと host が変わる。例：zenn.devevil.example）。
      path: z.string().regex(/^\/[A-Za-z0-9_-][^\s]*$/),
      liked_count: z.int().min(0),
      published_at: z.string().min(1),
    }),
  ),
});

// Qiita API v2 の記事一覧の返事の形。
const QiitaResponseSchema = z.array(
  z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    url: z.url(),
    likes_count: z.int().min(0),
    created_at: z.string().min(1),
  }),
);

/** 小文字にし、英数字以外を _ にする。 */
function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "_");
}

/** Zenn の記事一覧を、根拠（article）の配列にする。形が壊れていれば例外を投げる。 */
export function zennToEvidences(response: unknown): Evidence[] {
  const parsed = ZennResponseSchema.parse(response);
  return parsed.articles.map((article) =>
    EvidenceSchema.parse({
      id: `ev_zenn_${normalize(article.slug)}`,
      kind: "article",
      site: "zenn",
      title: article.title,
      occurredAt: article.published_at,
      url: `https://zenn.dev${article.path}`,
      likeCount: article.liked_count,
    }),
  );
}

/** Qiita の記事一覧を、根拠（article）の配列にする。形が壊れていれば例外を投げる。 */
export function qiitaToEvidences(response: unknown): Evidence[] {
  const parsed = QiitaResponseSchema.parse(response);
  return parsed.map((item) =>
    EvidenceSchema.parse({
      id: `ev_qiita_${normalize(item.id)}`,
      kind: "article",
      site: "qiita",
      title: item.title,
      occurredAt: item.created_at,
      url: item.url,
      likeCount: item.likes_count,
    }),
  );
}
