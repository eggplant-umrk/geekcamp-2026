import type { AppType } from "@next-commit/api";
import type {
  CreateDiagnosisRequest,
  Diagnosis,
  Notebook,
  QuestionList,
  SavedPraise,
  SavePraiseRequest,
} from "@next-commit/shared";
import {
  DiagnosisSchema,
  ErrorResponseSchema,
  NotebookSchema,
  QuestionListSchema,
  SavedPraiseSchema,
} from "@next-commit/shared";
import { hc } from "hono/client";
import { createDemoBackend, createDemoFetchers, parseDemoOptions } from "../demo/backend";
import { ApiError } from "./errors";
import { apiBaseUrl, apiFallbackUrl, apiMode, currentSearch } from "./mode";
import { newRequestId, SendFailedError, type SendStage, sendWithRecovery } from "./resend";
import { setSendStage } from "./sendStatus";
import { type AccessTokenProvider, currentAccessToken, notifyUnauthorized } from "./session";

// 登録の口は session.ts にある。前からの読み込み先（client.ts）でも使えるように、ここからも出す。
export {
  type AccessTokenProvider,
  setAccessTokenProvider,
  setUnauthorizedHandler,
} from "./session";

// 画面や既存のテストが client から読めるように、そのまま出す。
export { ApiError };

// 取りに行く処理は、このファイルにまとめる。
// 型つきの呼び出し（hono/client）で道の名前を間違えないようにし、
// 返事は shared の Zod で確かめてから返す（型と実際の中身を両方守る）。
// 道の名前の一覧は endpoints.ts。api/ と同じことを endpoints.test.ts が確かめる。

/** fetch の差し替え口の型（テストで app.request に流すために使う）。 */
type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** 型つきの呼び出し口を作る。fetch と置き場所は省略できる（省略すると今の設定を使う）。 */
export function createApiClient(baseUrl: string = apiBaseUrl, fetchImpl?: FetchLike) {
  return hc<AppType>(baseUrl, fetchImpl ? { fetch: fetchImpl } : undefined);
}

const client = createApiClient();

/** エラーの返事の形が違う・読めないときの決まった文。 */
export const COMMUNICATION_FAILED_MESSAGE = "通信に失敗しました。";

/** エラーの返事を shared の形で読む。読めなければ決まった文。 */
async function readApiError(response: Response): Promise<ApiError> {
  try {
    const parsed = ErrorResponseSchema.safeParse(await response.json());
    if (parsed.success) {
      return new ApiError(parsed.data.error.message, response.status, parsed.data.error.code);
    }
  } catch {
    // JSON ではない返事（HTML など）は、下の決まった文にする。
  }
  return new ApiError(COMMUNICATION_FAILED_MESSAGE, response.status);
}

/** 返事を確かめて返す。エラーの返事のときは、message を持つ ApiError を投げる。 */
async function parseResponse<T>(
  response: Response,
  schema: { parse: (value: unknown) => T },
): Promise<T> {
  if (!response.ok) {
    if (response.status === 401) notifyUnauthorized();
    throw await readApiError(response);
  }
  return schema.parse(await response.json());
}

/** 取得の関数を作る。api に向けたテストでは、fetch を差し替えた口を渡す。 */
export function createFetchers(
  api: ReturnType<typeof createApiClient>,
  getAccessToken?: AccessTokenProvider,
  options: {
    /** 診断の要求を送っている段階（送っている・送り直している）を知らせる口。 */
    onSendStage?: (stage: SendStage) => void;
    /** 要求ごとの ID を作る。テストで決まったものを渡す。 */
    newRequestId?: () => string;
    /**
     * 予備の診断の口（Supabase Edge Functions）。渡すと、Cloudflare に 2 回送っても落ちたときだけ、
     * 同じ requestId でここに 1 回送る（api は同じ requestId を 2 回数えない）。
     */
    fallbackApi?: ReturnType<typeof createApiClient>;
  } = {},
) {
  /** トークンがあれば Authorization: Bearer を付ける。 */
  async function authOptions(): Promise<{ headers: Record<string, string> }> {
    const token = getAccessToken ? await getAccessToken() : null;
    return { headers: token ? { Authorization: `Bearer ${token}` } : {} };
  }

  return {
    /** いちばん新しい診断の結果を取る。 */
    async fetchLatestDiagnosis(): Promise<Diagnosis> {
      const response = await api.api.diagnoses.latest.$get(undefined, await authOptions());
      return parseResponse(response, DiagnosisSchema);
    },
    /** 話せるネタ帳を取る。 */
    async fetchNotebook(): Promise<Notebook> {
      const response = await api.api.notebook.$get(undefined, await authOptions());
      return parseResponse(response, NotebookSchema);
    },
    /** AI の短い質問の一覧を取る。ログインは要らない。 */
    async fetchQuestions(): Promise<QuestionList> {
      const response = await api.api.questions.$get();
      return parseResponse(response, QuestionListSchema);
    },
    /** 診断を作る（POST /api/diagnoses。201）。ログインが要る。 */
    // 落ちた（Cloudflare の CPU の上限・つながらない）ときは、同じ requestId で 1 回だけ自動で送り直す。
    // api は同じ requestId の要求を 2 回数えない・AI を 2 回呼ばない。2 回目も落ちたら、今のエラーの画面を出す。
    async createDiagnosis(request: CreateDiagnosisRequest): Promise<Diagnosis> {
      const requestId = (options.newRequestId ?? newRequestId)();
      const sendTo = (target: ReturnType<typeof createApiClient>) => async () =>
        target.api.diagnoses.$post({ json: request, query: { requestId } }, await authOptions());
      const send = sendTo(api);
      let response: Response;
      try {
        response = await sendWithRecovery(
          [
            { stage: "sending", send },
            { stage: "retrying", send },
            ...(options.fallbackApi
              ? [{ stage: "fallback" as const, send: sendTo(options.fallbackApi) }]
              : []),
          ],
          options.onSendStage,
        );
      } catch (error) {
        if (error instanceof SendFailedError) throw new ApiError(COMMUNICATION_FAILED_MESSAGE, 0);
        throw error;
      }
      return parseResponse(response, DiagnosisSchema);
    },
    /** ほめた点をネタ帳に保存する（POST /api/notebook。200 も 201 も成功）。ログインが要る。 */
    async savePraise(request: SavePraiseRequest): Promise<SavedPraise> {
      const response = await api.api.notebook.$post({ json: request }, await authOptions());
      return parseResponse(response, SavedPraiseSchema);
    },
  };
}

type Fetchers = ReturnType<typeof createFetchers>;

/** demo の見本を、api と同じ形の関数にそろえる。入力は見ず、見本の流れどおりに返す。 */
function createDemoApiFetchers(): Fetchers {
  const demo = createDemoFetchers(createDemoBackend(parseDemoOptions(currentSearch())));
  return {
    fetchLatestDiagnosis: demo.fetchLatestDiagnosis,
    fetchNotebook: demo.fetchNotebook,
    fetchQuestions: demo.fetchQuestions,
    createDiagnosis: () => demo.createDiagnosis(),
    savePraise: (request) => demo.savePraise(request.diagnosisId, request.praiseIndex),
  };
}

// queryFn に渡すので、引数なしの関数として出す（react-query が引数を渡しても影響しない）。
// demo のときは、外へ問い合わせず、見本（web/src/demo/）を返す。fetch も MSW も使わない。
const fetchers: Fetchers =
  apiMode === "demo"
    ? createDemoApiFetchers()
    : createFetchers(client, currentAccessToken, {
        onSendStage: setSendStage,
        ...(apiFallbackUrl ? { fallbackApi: createApiClient(apiFallbackUrl) } : {}),
      });

/** いちばん新しい診断の結果を取る。 */
export const fetchLatestDiagnosis = (): Promise<Diagnosis> => fetchers.fetchLatestDiagnosis();

/** 話せるネタ帳を取る。 */
export const fetchNotebook = (): Promise<Notebook> => fetchers.fetchNotebook();

/** AI の短い質問の一覧を取る。 */
export const fetchQuestions = (): Promise<QuestionList> => fetchers.fetchQuestions();

/** 診断を作る。demo では入力を見ず、次の見本の診断を返す。 */
export const createDiagnosis = (request: CreateDiagnosisRequest): Promise<Diagnosis> =>
  fetchers.createDiagnosis(request);

/** ほめた点をネタ帳に保存する。 */
export const savePraise = (request: SavePraiseRequest): Promise<SavedPraise> =>
  fetchers.savePraise(request);
