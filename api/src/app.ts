import { OpenAPIHono } from "@hono/zod-openapi";
import { DiagnosisSchema, type ErrorResponse } from "@next-commit/shared";
import { HTTPException } from "hono/http-exception";
import { type AuthPort, UnauthorizedError } from "./auth";
import type { GithubLoginResolver } from "./auth/github-login";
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
  savePraiseRoute,
} from "./routes/routes";
import type { DiagnosisStore } from "./store";
import { buildSavedPraise } from "./store/notebook";

export interface AppDeps {
  store: DiagnosisStore;
  /** 診断を作る処理。渡さないと POST /api/diagnoses は 503 を返す。 */
  runner?: DiagnosisRunner;
  auth: AuthPort;
  /**
   * 本人の GitHub の login を引く口。渡すと、診断できるのは本人の login だけになり、
   * 引けない（null）ときも 403。本番は必ず渡す。見本・手元は渡さない（確かめない）。
   */
  githubLoginResolver?: GithubLoginResolver;
  /** 保存したほめ言葉の ID を作る（sp_ で始まる）。省略すると、時刻と乱数から作る。 */
  newSavedPraiseId?: () => string;
  /** 今の日時（ISO 8601、時差つき）。省略すると今の時刻。 */
  now?: () => string;
}

const defaultSavedPraiseId = () =>
  `sp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

const FORBIDDEN_LOGIN_MESSAGE = "自分の GitHub アカウントだけ診断できます。";

const errorBody = (code: string, message: string): ErrorResponse => ({
  error: { code, message },
});

export function createApp({
  store,
  runner,
  auth,
  githubLoginResolver,
  newSavedPraiseId = defaultSavedPraiseId,
  now = () => new Date().toISOString(),
}: AppDeps) {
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
      const { userId } = await auth.getUser(c.req.raw);
      const latest = await store.getLatest(userId);
      if (!latest) return c.json(errorBody("not_found", "診断がまだ無い"), 404);
      return c.json(latest, 200);
    })
    .openapi(notebookRoute, async (c) => {
      const { userId } = await auth.getUser(c.req.raw);
      return c.json(await store.getNotebook(userId), 200);
    })
    .openapi(savePraiseRoute, async (c) => {
      const { userId } = await auth.getUser(c.req.raw);
      const { diagnosisId, praiseIndex } = c.req.valid("json");
      // 他人の診断は、無い診断と同じ 404（あることも教えない）。
      const diagnosis = await store.getById(userId, diagnosisId);
      if (!diagnosis) return c.json(errorBody("not_found", "その診断が無い"), 404);
      const candidate = buildSavedPraise(diagnosis, praiseIndex, {
        id: newSavedPraiseId(),
        savedAt: now(),
      });
      if (!candidate) return c.json(errorBody("not_found", "そのほめた点が無い"), 404);
      const { saved, created } = await store.savePraise(userId, candidate);
      return created ? c.json(saved, 201) : c.json(saved, 200);
    })
    .openapi(questionsRoute, (c) => c.json({ questions: [...QUESTIONS] }, 200))
    .openapi(createDiagnosisRoute, async (c) => {
      if (!runner) {
        return c.json(errorBody("not_implemented", "診断を作る処理がまだ無い"), 503);
      }
      const { userId } = await auth.getUser(c.req.raw);
      const request = c.req.valid("json");
      // 診断できる GitHub の login は、ログインした本人のものだけ（大文字小文字・前後の空白は区別しない）。
      // 本人の login は、トークンではなく resolver（本番は DB の auth.identities）から引く。引けなければ 403。
      if (githubLoginResolver) {
        const ownLogin = await githubLoginResolver.resolve(userId);
        const same =
          ownLogin !== null &&
          ownLogin.trim().toLowerCase() === request.githubLogin.trim().toLowerCase();
        if (!same) {
          return c.json(errorBody("forbidden_login", FORBIDDEN_LOGIN_MESSAGE), 403);
        }
      }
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
