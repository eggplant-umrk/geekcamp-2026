import { OpenAPIHono } from "@hono/zod-openapi";
import { DiagnosisSchema, errorResponse } from "@next-commit/shared";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { type AuthPort, type AuthUser, type RequestLike, UnauthorizedError } from "./auth";
import type { GithubLoginResolver } from "./auth/github-login";
import { createCorsMiddleware } from "./cors";
import { DiagnosisError } from "./diagnosis/errors";
import { reportFailure } from "./failure-log";
import { checkAnswers } from "./questions/answers";
import { QUESTIONS } from "./questions/questions";
import { createRequestLogMiddleware, type RequestLogSink } from "./request-log";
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
  /**
   * ブラウザからの呼び出しを許す画面の Origin の一覧。ここに無い Origin には CORS の見出しを付けない。
   * 省略すると、どの Origin も許さない。
   */
  allowedOrigins?: readonly string[];
  /** 1 回の呼び出しごとの 1 行のログの出力先。省略するとログを出さない。本番は console.log を渡す。 */
  requestLog?: RequestLogSink;
  /** 答えた口（cloudflare・supabase）。1 行のログに残す。 */
  servedBy?: string;
  /**
   * OpenAPI の文書（/api/openapi.json・/api/doc）を出すか。省略すると出す（手元・テスト）。
   * 本番は出さない（道の一覧と入力の形を、ログインなしで読ませない）。
   */
  exposeDoc?: boolean;
}

/** body の大きさの上限（バイト）。診断の入力は小さいので 16KB で足りる。 */
export const MAX_BODY_BYTES = 16 * 1024;

/** ログインなしで使える道。これ以外の /api/* は、入力を読む前にログインを確かめる。 */
const PUBLIC_PATHS: ReadonlySet<string> = new Set(["/api/health", "/api/questions"]);
/** OpenAPI の文書の道。文書を出すときだけ、ログインなしで読める。 */
const DOC_PATHS: ReadonlySet<string> = new Set(["/api/openapi.json", "/api/doc"]);

/** crypto.randomUUID（型が見えないので globalThis から取り出す）。 */
function randomUuid(): string {
  const webCrypto = (globalThis as unknown as { crypto?: { randomUUID?: () => string } }).crypto;
  if (!webCrypto?.randomUUID) throw new Error("crypto.randomUUID が使えない");
  return webCrypto.randomUUID();
}

// ID の決まり（sp_ ＋ 小文字・数字・_）に合わせて、UUID のハイフンを除く。
const defaultSavedPraiseId = () => `sp_${randomUuid().replace(/-/g, "")}`;

export function createApp({
  store,
  runner,
  auth,
  githubLoginResolver,
  newSavedPraiseId = defaultSavedPraiseId,
  now = () => new Date().toISOString(),
  allowedOrigins = [],
  requestLog,
  servedBy,
  exposeDoc = true,
}: AppDeps) {
  const base = new OpenAPIHono({
    // 入力が壊れているときは、共通のエラーの形で 400 を返す（Zod の文は返さない）。
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(errorResponse("invalid_request"), 400);
      }
    },
  });

  // 知らない道の 404 も、共通のエラーの形にする（Hono の既定の文字列は返さない）。
  base.notFound((c) => c.json(errorResponse("not_found"), 404));

  // ログは、いちばん外側（CORS のプリフライト・ログイン前の 401 も 1 行出す）。
  if (requestLog) base.use("*", createRequestLogMiddleware({ sink: requestLog, servedBy }));

  // CORS は、ログインの確かめより前。プリフライト（OPTIONS）を 401 にしないため。
  base.use("/api/*", createCorsMiddleware(allowedOrigins));

  // 同じリクエストで確かめを 2 回しないように、確かめた結果を覚える。
  const users = new WeakMap<object, AuthUser>();
  const getUser = async (request: RequestLike): Promise<AuthUser> => {
    const known = users.get(request);
    if (known) return known;
    const user = await auth.getUser(request);
    users.set(request, user);
    return user;
  };

  // 道を付け忘れても守れるように、公開の道以外の /api/* は、入力を読む前に一律でログインを確かめる。
  // 先に 401 を返す。ログインした人にだけ body の上限（413）をかける。
  base.use("/api/*", async (c, next) => {
    const isPublic = PUBLIC_PATHS.has(c.req.path) || (exposeDoc && DOC_PATHS.has(c.req.path));
    if (!isPublic) await getUser(c.req.raw);
    await next();
  });
  base.use(
    "/api/*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json(errorResponse("payload_too_large"), 413),
    }),
  );

  const app = base
    .openapi(healthRoute, (c) => c.json({ status: "ok" as const }, 200))
    .openapi(latestDiagnosisRoute, async (c) => {
      const { userId } = await getUser(c.req.raw);
      const latest = await store.getLatest(userId);
      if (!latest) return c.json(errorResponse("not_found"), 404);
      return c.json(latest, 200);
    })
    .openapi(notebookRoute, async (c) => {
      const { userId } = await getUser(c.req.raw);
      return c.json(await store.getNotebook(userId), 200);
    })
    .openapi(savePraiseRoute, async (c) => {
      const { userId } = await getUser(c.req.raw);
      const { diagnosisId, praiseIndex } = c.req.valid("json");
      // 他人の診断は、無い診断と同じ 404（あることも教えない）。
      const diagnosis = await store.getById(userId, diagnosisId);
      if (!diagnosis) return c.json(errorResponse("not_found"), 404);
      const candidate = buildSavedPraise(diagnosis, praiseIndex, {
        id: newSavedPraiseId(),
        savedAt: now(),
      });
      if (!candidate) return c.json(errorResponse("not_found"), 404);
      const { saved, created } = await store.savePraise(userId, candidate);
      return created ? c.json(saved, 201) : c.json(saved, 200);
    })
    .openapi(questionsRoute, (c) => c.json({ questions: [...QUESTIONS] }, 200))
    .openapi(createDiagnosisRoute, async (c) => {
      if (!runner) {
        return c.json(errorResponse("not_implemented"), 503);
      }
      const { userId } = await getUser(c.req.raw);
      const request = c.req.valid("json");
      // 診断できる GitHub の login は、ログインした本人のものだけ（大文字小文字・前後の空白は区別しない）。
      // 本人の login は、トークンではなく resolver（本番は DB の auth.identities）から引く。引けなければ 403。
      if (githubLoginResolver) {
        const ownLogin = await githubLoginResolver.resolve(userId);
        const same =
          ownLogin !== null &&
          ownLogin.trim().toLowerCase() === request.githubLogin.trim().toLowerCase();
        if (!same) {
          return c.json(errorResponse("forbidden_login"), 403);
        }
      }
      // 知らない問い・重なった答え・選択肢に無い答えは 400。
      const problems = checkAnswers(request.answers ?? [], QUESTIONS);
      if (problems.length > 0) {
        return c.json(errorResponse("invalid_answers"), 400);
      }
      // runner の返事も、shared の Zod（根拠 ID・イベント ID の実在を含む）で確かめてから返す。
      const { requestId } = c.req.valid("query");
      const report = (reason: string) => reportFailure(c, reason);
      const diagnosis = DiagnosisSchema.parse(
        await runner.run({ userId, request, requestId, report }),
      );
      // 送り直しで前の診断を返すときは、同じ ID なので入れ直さない（save は同じ ID なら何もしない）。
      await store.save(diagnosis);
      await runner.complete?.({ userId, requestId, diagnosisId: diagnosis.id, report });
      return c.json(diagnosis, 201);
    });

  // 壊れた JSON など、Hono が投げる 4xx も共通のエラーの形にする。
  // 返す文は shared/ の表だけ。内部の理由（例外の文）は返さない。
  app.onError((error, c) => {
    // ログインが要る（Authorization が無い・正しくない）。
    if (error instanceof UnauthorizedError) {
      return c.json(errorResponse("unauthorized"), 401);
    }
    if (error instanceof HTTPException && error.status === 400) {
      return c.json(errorResponse("invalid_request"), 400);
    }
    // 診断を作る途中の、返す形が決まったエラー（422・429・502）。
    if (error instanceof DiagnosisError) {
      // 理由の種類だけをログに出す（返す文は変えない）。
      if (error.reason) reportFailure(c, error.reason);
      return c.json(errorResponse(error.code), error.status);
    }
    return c.json(errorResponse("internal_error"), 500);
  });

  // OpenAPI の文書。/api/doc は画面を作る人向けの入り口（docs/api.md）。中身は同じ。
  // 本番（exposeDoc: false）では出さない。ログインなしは 401、ログインしても 404。
  if (exposeDoc) {
    const openApiConfig = {
      openapi: "3.0.0",
      info: { title: "nobishiro API", version: "0.0.0" },
    } as const;
    app.doc("/api/openapi.json", openApiConfig);
    app.doc("/api/doc", openApiConfig);
  }

  return app;
}
