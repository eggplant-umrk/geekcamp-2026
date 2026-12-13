import { createRoute } from "@hono/zod-openapi";
import {
  CreateDiagnosisRequestSchema,
  DiagnosisSchema,
  ErrorResponseSchema,
  HealthResponseSchema,
  NotebookSchema,
  QuestionListSchema,
  SavedPraiseSchema,
  SavePraiseRequestSchema,
} from "@next-commit/shared";

// 道の定義。入出力の形は shared/ の Zod だけを使う。

const json = <T>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

export const healthRoute = createRoute({
  method: "get",
  path: "/api/health",
  responses: { 200: json(HealthResponseSchema, "動いている") },
});

export const latestDiagnosisRoute = createRoute({
  method: "get",
  path: "/api/diagnoses/latest",
  responses: {
    200: json(DiagnosisSchema, "いちばん新しい診断"),
    404: json(ErrorResponseSchema, "診断がまだ無い"),
  },
});

export const notebookRoute = createRoute({
  method: "get",
  path: "/api/notebook",
  responses: { 200: json(NotebookSchema, "話せるネタ帳") },
});

export const savePraiseRoute = createRoute({
  method: "post",
  path: "/api/notebook",
  request: {
    body: { content: { "application/json": { schema: SavePraiseRequestSchema } } },
  },
  responses: {
    200: json(SavedPraiseSchema, "同じ点が既に保存してあったので、今あるものを返した"),
    201: json(SavedPraiseSchema, "保存した"),
    400: json(ErrorResponseSchema, "入力が正しくない"),
    404: json(ErrorResponseSchema, "その診断、またはほめた点が無い"),
  },
});

export const createDiagnosisRoute = createRoute({
  method: "post",
  path: "/api/diagnoses",
  request: {
    body: { content: { "application/json": { schema: CreateDiagnosisRequestSchema } } },
  },
  responses: {
    201: json(DiagnosisSchema, "診断を作った"),
    400: json(ErrorResponseSchema, "入力が正しくない"),
    403: json(ErrorResponseSchema, "自分の GitHub アカウント以外は診断できない（forbidden_login）"),
    429: json(ErrorResponseSchema, "今日の回数の上限に達した（rate_limited）"),
    503: json(ErrorResponseSchema, "診断を作る処理がまだ無い"),
  },
});

export const questionsRoute = createRoute({
  method: "get",
  path: "/api/questions",
  responses: { 200: json(QuestionListSchema, "AI の短い質問の一覧") },
});
