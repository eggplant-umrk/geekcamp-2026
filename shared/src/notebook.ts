import { z } from "zod";
import { PraiseSchema } from "./ai";
import { DateTimeSchema, EvidenceSchema } from "./evidence";

// 話せるネタ帳：利用者が保存したほめ言葉の一覧。API が返し、画面が受け取る形。
// 面接などで話すときに根拠も見られるよう、ほめ言葉が引用した根拠も一緒に持つ。

/** 保存したほめ言葉の ID。コードが付ける（例：sp_1）。 */
export const SavedPraiseIdSchema = z
  .string()
  .regex(/^sp_[a-z0-9_]+$/, "保存したほめ言葉の ID は sp_ で始める");
export type SavedPraiseId = z.infer<typeof SavedPraiseIdSchema>;

/** 保存したほめ言葉 1 つ。 */
export const SavedPraiseSchema = z
  .strictObject({
    id: SavedPraiseIdSchema,
    /** もとの診断の ID。 */
    diagnosisId: z.string().min(1),
    /** 保存した日時。 */
    savedAt: DateTimeSchema,
    /** 保存したほめ言葉（診断の ai.praises の 1 つ）。 */
    praise: PraiseSchema,
    /** ほめ言葉が引用した根拠（保存したときの写し）。 */
    evidences: z.array(EvidenceSchema).min(1),
  })
  .superRefine((saved, ctx) => {
    const evidenceIdSet = new Set(saved.evidences.map((evidence) => evidence.id));
    // ほめ言葉が引用した根拠 ID は、一緒に持っている根拠に実在しないといけない。
    saved.praise.evidenceIds.forEach((id, index) => {
      if (!evidenceIdSet.has(id)) {
        ctx.addIssue({
          code: "custom",
          path: ["praise", "evidenceIds", index],
          message: `実在しない根拠 ID: ${id}`,
        });
      }
    });
  });
export type SavedPraise = z.infer<typeof SavedPraiseSchema>;

export const NotebookSchema = z
  .strictObject({
    /** この形の版。形を変えたら上げる。 */
    schemaVersion: z.literal(1),
    /** 利用者の ID（Supabase Auth の ID を使う想定）。 */
    userId: z.uuid(),
    savedPraises: z.array(SavedPraiseSchema),
  })
  .superRefine((notebook, ctx) => {
    const seen = new Set<string>();
    notebook.savedPraises.forEach((saved, index) => {
      if (seen.has(saved.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["savedPraises", index, "id"],
          message: `保存したほめ言葉の ID が重なっている: ${saved.id}`,
        });
      }
      seen.add(saved.id);
    });
  });
export type Notebook = z.infer<typeof NotebookSchema>;

/**
 * POST /api/notebook の入力：診断のほめた点を 1 つ保存する。
 * ほめた点は、診断の ai.praises の何番目か（0 から）で指す。
 */
export const SavePraiseRequestSchema = z.strictObject({
  /** 保存したいほめた点がある診断の ID。 */
  diagnosisId: z.string().min(1),
  /** 診断の ai.praises の番号（0 から）。 */
  praiseIndex: z.number().int().min(0),
});
export type SavePraiseRequest = z.infer<typeof SavePraiseRequestSchema>;
