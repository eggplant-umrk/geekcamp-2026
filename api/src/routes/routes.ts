import { createRoute, z } from "@hono/zod-openapi";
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

import { REQUEST_ID_PATTERN } from "../diagnosis/attempts";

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
    401: json(ErrorResponseSchema, "ログインが要る（unauthorized）"),
    404: json(ErrorResponseSchema, "診断がまだ無い（not_found）"),
  },
});

export const notebookRoute = createRoute({
  method: "get",
  path: "/api/notebook",
  responses: {
    200: json(NotebookSchema, "話せるネタ帳"),
    401: json(ErrorResponseSchema, "ログインが要る（unauthorized）"),
  },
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
    400: json(ErrorResponseSchema, "入力が正しくない（invalid_request）"),
    401: json(ErrorResponseSchema, "ログインが要る（unauthorized）"),
    404: json(ErrorResponseSchema, "その診断、またはほめた点が無い（not_found）"),
    413: json(ErrorResponseSchema, "入力が大きすぎる（payload_too_large）"),
  },
});

export const createDiagnosisRoute = createRoute({
  method: "post",
  path: "/api/diagnoses",
  request: {
    // requestId は、画面が「診断する」を押すたびに 1 つ作る ID（落ちて送り直しても同じ）。
    // body ではなく ?requestId= で受ける（body は shared の形のまま。古い api に送っても無視されるだけ）。
    query: z.object({ requestId: z.string().regex(REQUEST_ID_PATTERN).optional() }),
    body: { content: { "application/json": { schema: CreateDiagnosisRequestSchema } } },
  },
  responses: {
    201: json(DiagnosisSchema, "診断を作った"),
    400: json(ErrorResponseSchema, "入力が正しくない（400 系）"),
    401: json(ErrorResponseSchema, "ログインが要る（unauthorized）"),
    403: json(ErrorResponseSchema, "自分以外の GitHub は診断できない"),
    409: json(
      ErrorResponseSchema,
      "同じ requestId の要求が、AI を呼んでいる途中（diagnosis_in_progress）",
    ),
    413: json(ErrorResponseSchema, "入力が大きすぎる（payload_too_large）"),
    422: json(ErrorResponseSchema, "活動の根拠が無い（no_evidence）"),
    429: json(ErrorResponseSchema, "今日の回数の上限に達した"),
    502: json(ErrorResponseSchema, "GitHub・AI が使えない（502 系）"),
    503: json(ErrorResponseSchema, "診断を作る処理がまだ無い（not_implemented）"),
  },
});

export const questionsRoute = createRoute({
  method: "get",
  path: "/api/questions",
  responses: { 200: json(QuestionListSchema, "AI の短い質問の一覧") },
});
