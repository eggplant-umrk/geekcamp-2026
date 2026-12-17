import { app } from "@next-commit/api";
import { DiagnosisSchema, ERROR_MESSAGES } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import { FALLBACK_LINE, RETRYING_LINE, statusLine, waitingLine } from "../lib/progress";
import { ApiError, COMMUNICATION_FAILED_MESSAGE, createApiClient, createFetchers } from "./client";
import { isPlatformFailure, type SendStage } from "./resend";

// 診断の要求が落ちたときの自動の送り直し。本物の api/ の app に、落ちる返事を前に挟んで試す。

const REQUEST_ID = "0f8c2b1e-7d4a-4c1b-9a8e-1234567890ab";
const body = { githubLogin: "example-sophomore", interests: ["web"] };

/** Cloudflare が CPU の上限で止めたときの返事（JSON ではない 503）。 */
const cpuLimitResponse = () =>
  new Response("<html>Error 1102 Worker exceeded resource limits</html>", {
    status: 503,
    headers: { "Content-Type": "text/html" },
  });

type Failure = "cpu" | "network" | Response;

/** 前から順に failures を返し、尽きたら本物の app に流す。送った requestId と段階と送り先を覚える。 */
function setup(failures: Failure[], options: { fallback?: boolean } = {}) {
  const requestIds: (string | null)[] = [];
  const hosts: string[] = [];
  const stages: SendStage[] = [];
  const queue = [...failures];
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    requestIds.push(new URL(request.url).searchParams.get("requestId"));
    hosts.push(new URL(request.url).host);
    const next = queue.shift();
    if (next === "network") throw new TypeError("Failed to fetch");
    if (next === "cpu") return cpuLimitResponse();
    if (next) return next;
    return app.request(
      new Request(
        new URL(new URL(request.url).pathname + new URL(request.url).search, "http://localhost"),
        request,
      ),
    );
  };
  const api = createApiClient("http://localhost", fetchImpl);
  const fetchers = createFetchers(api, undefined, {
    onSendStage: (stage) => stages.push(stage),
    newRequestId: () => REQUEST_ID,
    ...(options.fallback
      ? { fallbackApi: createApiClient("http://fallback.test", fetchImpl) }
      : {}),
  });
  return { fetchers, requestIds, stages, hosts };
}

describe("診断の要求の自動の送り直し", () => {
  it("CPU の上限（Error 1102 の 503）で落ちたら、同じ requestId で 1 回だけ送り直して診断を返す", async () => {
    const { fetchers, requestIds, stages } = setup(["cpu"]);
    const diagnosis = await fetchers.createDiagnosis(body);
    expect(DiagnosisSchema.safeParse(diagnosis).success).toBe(true);
    expect(requestIds).toEqual([REQUEST_ID, REQUEST_ID]);
    expect(stages).toEqual(["sending", "retrying"]);
  });

  it("つながらなかったときも、1 回だけ送り直す", async () => {
    const { fetchers, requestIds } = setup(["network"]);
    await expect(fetchers.createDiagnosis(body)).resolves.toBeDefined();
    expect(requestIds).toHaveLength(2);
  });

  it("2 回とも落ちたら、送り直しはそれ以上せず、今のエラーの文（通信に失敗しました）を出す", async () => {
    const { fetchers, requestIds } = setup(["cpu", "cpu", "cpu"]);
    const error = await fetchers.createDiagnosis(body).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe(COMMUNICATION_FAILED_MESSAGE);
    expect((error as ApiError).status).toBe(503);
    expect(requestIds).toHaveLength(2);
  });

  it("2 回ともつながらなければ、状態 0 の通信の失敗", async () => {
    const { fetchers, requestIds } = setup(["network", "network", "network"]);
    const error = await fetchers.createDiagnosis(body).catch((caught: unknown) => caught);
    expect((error as ApiError).status).toBe(0);
    expect((error as ApiError).message).toBe(COMMUNICATION_FAILED_MESSAGE);
    expect(requestIds).toHaveLength(2);
  });

  it("api の決まったエラー（502 ai_failed・429）は落ちたのではないので、送り直さない", async () => {
    for (const code of ["ai_failed", "rate_limited"] as const) {
      const status = code === "ai_failed" ? 502 : 429;
      const { fetchers, requestIds } = setup([
        Response.json({ error: { code, message: ERROR_MESSAGES[code] } }, { status }),
      ]);
      const error = await fetchers.createDiagnosis(body).catch((caught: unknown) => caught);
      expect((error as ApiError).code).toBe(code);
      expect(requestIds).toHaveLength(1);
    }
  });

  it("落ちたかの見分け：5xx で決まった形でないものだけ", async () => {
    expect(await isPlatformFailure(cpuLimitResponse())).toBe(true);
    expect(await isPlatformFailure(new Response("", { status: 502 }))).toBe(true);
    expect(
      await isPlatformFailure(
        Response.json(
          { error: { code: "ai_failed", message: ERROR_MESSAGES.ai_failed } },
          { status: 502 },
        ),
      ),
    ).toBe(false);
    expect(await isPlatformFailure(new Response("", { status: 404 }))).toBe(false);
  });
});

describe("予備の口（Supabase）への切り替え", () => {
  it("Cloudflare に 2 回送っても落ちたら、同じ requestId で予備の口に 1 回送って診断を返す", async () => {
    const { fetchers, requestIds, stages, hosts } = setup(["cpu", "cpu"], { fallback: true });
    const diagnosis = await fetchers.createDiagnosis(body);
    expect(DiagnosisSchema.safeParse(diagnosis).success).toBe(true);
    expect(requestIds).toEqual([REQUEST_ID, REQUEST_ID, REQUEST_ID]);
    expect(hosts).toEqual(["localhost", "localhost", "fallback.test"]);
    expect(stages).toEqual(["sending", "retrying", "fallback"]);
  });

  it("Cloudflare の 2 回目で通れば、予備の口には送らない", async () => {
    const { fetchers, hosts } = setup(["cpu"], { fallback: true });
    await fetchers.createDiagnosis(body);
    expect(hosts).toEqual(["localhost", "localhost"]);
  });

  it("api の決まったエラー（429）は、予備の口にも送らない", async () => {
    const { fetchers, hosts } = setup(
      [
        Response.json(
          { error: { code: "rate_limited", message: ERROR_MESSAGES.rate_limited } },
          { status: 429 },
        ),
      ],
      { fallback: true },
    );
    await expect(fetchers.createDiagnosis(body)).rejects.toBeInstanceOf(ApiError);
    expect(hosts).toEqual(["localhost"]);
  });

  it("予備の口も落ちたら、今のエラーの画面（通信に失敗しました）", async () => {
    const { fetchers, hosts } = setup(["cpu", "network", "cpu"], { fallback: true });
    const error = await fetchers.createDiagnosis(body).catch((caught: unknown) => caught);
    expect((error as ApiError).message).toBe(COMMUNICATION_FAILED_MESSAGE);
    expect(hosts).toHaveLength(3);
  });

  it("予備の URL が無いときは、予備に送らない（今までどおり 2 回まで）", async () => {
    const { fetchers, hosts } = setup(["cpu", "cpu", "cpu"]);
    await expect(fetchers.createDiagnosis(body)).rejects.toBeInstanceOf(ApiError);
    expect(hosts).toEqual(["localhost", "localhost"]);
  });
});

describe("待ち時間の一言", () => {
  it("予備の口に送っている間は、その一言を出す", () => {
    expect(waitingLine(50, "fallback")).toBe(FALLBACK_LINE);
  });

  it("送り直している間は、数字に関係なく送り直しの一言を出す", () => {
    expect(waitingLine(10, "retrying")).toBe(RETRYING_LINE);
    expect(waitingLine(90, "retrying")).toBe(RETRYING_LINE);
    expect(waitingLine(10, "sending")).toBe(statusLine(10));
  });
});
