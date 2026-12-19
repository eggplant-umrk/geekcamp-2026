import { z } from "zod";
import { DateTimeSchema } from "./evidence";
import { HttpUrlSchema } from "./url";

// イベント：1日1回のバッチで取って保存したもの。利用者の操作でそのつど取りに行かない。

/** イベントの取得元。connpass と、チャレンジ掲示板（公開の items.json）。 */
export const EventSourceNameSchema = z.enum(["connpass", "challenge_board"]);
export type EventSourceName = z.infer<typeof EventSourceNameSchema>;

/** イベントの ID。コードが付ける（例：evt_connpass_12345、evt_board_aichi_startup_battle）。 */
export const EventIdSchema = z.string().regex(/^evt_[a-z0-9_]+$/, "イベント ID は evt_ で始める");
export type EventId = z.infer<typeof EventIdSchema>;

/** むずかしさ。コードが決める。 */
export const EventDifficultySchema = z.enum(["beginner", "intermediate", "advanced", "unknown"]);

export const EventSchema = z.strictObject({
  id: EventIdSchema,
  source: EventSourceNameSchema,
  /** 取ってきた先での ID。 */
  sourceEventId: z.string().min(1),
  title: z.string().min(1),
  url: HttpUrlSchema,
  startsAt: DateTimeSchema,
  endsAt: DateTimeSchema.nullable(),
  /**
   * 募集・提出の締切（2026/12/19 に足した）。分からないときは null か、項目が無い。
   * 掲示板の件は日付だけなので、日本時間の 0:00 を入れる（その日いっぱいまで）。
   * 前からある行と診断には項目が無いので、無くても通す。
   */
  deadline: DateTimeSchema.nullable().optional(),
  /** 開き方。 */
  format: z.enum(["online", "offline", "hybrid", "unknown"]),
  /** 場所。オンラインや不明のときは null。 */
  place: z.string().min(1).nullable(),
  tags: z.array(z.string().min(1)),
  difficulty: EventDifficultySchema,
  /** バッチで取った日時。 */
  fetchedAt: DateTimeSchema,
});
export type Event = z.infer<typeof EventSchema>;
