import { OpenAPIHono } from "@hono/zod-openapi";
import { DiagnosisSchema, type ErrorResponse } from "@next-commit/shared";
import { HTTPException } from "hono/http-exception";
import { type AuthPort, UnauthorizedError } from "./auth";
import { DiagnosisError } from "./diagnosis/errors";
import { checkAnswers } from "./questions/answers";
import { QUESTIONS } from "./questions/questions";
import type { DiagnosisRunner } from "./routes/diagnosis-runner";
import {
  createDiagnosisRoute,
  healthRoute,
  latestDiagnosisRoute,
  notebookRoute,
  questionsRoute,
} from "./routes/routes";
import type { DiagnosisStore } from "./store";

export interface AppDeps {
  store: DiagnosisStore;
  /** 診断を作る処理。渡さないと POST /api/diagnoses は 503 を返す。 */
  runner?: DiagnosisRunner;
  auth: AuthPort;
}

const errorBody = (code: string, message: string): ErrorResponse => ({
  error: { code, message },
});

export function createApp({ store, runner, auth }: AppDeps) {
  const app = new OpenAPIHono({
    // 入力が壊れているときは、共通のエラーの形で 400 を返す。
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(errorBody("invalid_request", result.error.message), 400);
      }
    },
  })
    .openapi(healthRoute, (c) => c.json({ status: "ok" as const }, 200))
    .openapi(latestDiagnosisRoute, async (c) => {
      const userId = await auth.getUserId(c.req.raw);
      const latest = await store.getLatest(userId);
      if (!latest) return c.json(errorBody("not_found", "診断がまだ無い"), 404);
      return c.json(latest, 200);
    })
    .openapi(notebookRoute, async (c) => {
      const userId = await auth.getUserId(c.req.raw);
      return c.json(await store.getNotebook(userId), 200);
    })
    .openapi(questionsRoute, (c) => c.json({ questions: [...QUESTIONS] }, 200))
    .openapi(createDiagnosisRoute, async (c) => {
      if (!runner) {
        return c.json(errorBody("not_implemented", "診断を作る処理がまだ無い"), 503);
      }
      const userId = await auth.getUserId(c.req.raw);
      const request = c.req.valid("json");
      // 知らない問い・重なった答え・選択肢に無い答えは 400。
      const problems = checkAnswers(request.answers ?? [], QUESTIONS);
      if (problems.length > 0) {
        return c.json(errorBody("invalid_answers", problems.join(" / ")), 400);
      }
      // runner の返事も、shared の Zod（根拠 ID・イベント ID の実在を含む）で確かめてから返す。
      const diagnosis = DiagnosisSchema.parse(await runner.run({ userId, request }));
      await store.save(diagnosis);
      return c.json(diagnosis, 201);
    });

  // 壊れた JSON など、Hono が投げる 4xx も共通のエラーの形にする。
  app.onError((error, c) => {
    // ログインが要る（Authorization が無い・正しくない）。
    if (error instanceof UnauthorizedError) {
      return c.json(errorBody("unauthorized", error.message), 401);
    }
    if (error instanceof HTTPException && error.status === 400) {
      return c.json(errorBody("invalid_request", "入力が正しくない"), 400);
    }
    // 診断を作る途中の、返す形が決まったエラー（422・502）。
    if (error instanceof DiagnosisError) {
      return c.json(errorBody(error.code, error.message), error.status);
    }
    return c.json(errorBody("internal_error", "サーバーでエラーが起きた"), 500);
  });

  app.doc("/api/openapi.json", {
    openapi: "3.0.0",
    info: { title: "next-commit API", version: "0.0.0" },
  });

  return app;
}
