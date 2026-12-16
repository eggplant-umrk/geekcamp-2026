import { DiagnosisSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import activityExample from "../../shared/examples/some-activity.json";
import { buildApp } from "./index";

const sampleUser = DiagnosisSchema.parse(activityExample);
const otherUser = "33333333-3333-4333-8333-333333333333";
const headers = { "X-Debug-User-Id": otherUser };

describe("X-Debug-User-Id の扱い", () => {
  it("allowDebugUser: false ではヘッダーを見ず、見本の利用者の結果になる", async () => {
    const app = buildApp({ allowDebugUser: false });
    const res = await app.request("/api/diagnoses/latest", { headers });
    expect(res.status).toBe(200);
    expect(DiagnosisSchema.parse(await res.json()).userId).toBe(sampleUser.userId);
  });

  it("allowDebugUser: true ではヘッダーの利用者が使われる（診断が無いので 404）", async () => {
    const app = buildApp({ allowDebugUser: true });
    const res = await app.request("/api/diagnoses/latest", { headers });
    expect(res.status).toBe(404);
  });
});

describe("本番の入口：DB の接続を、返事のあとに閉じる", () => {
  it("返事を返したあと、ctx.waitUntil で閉じる。閉じるのに失敗しても返事には響かない", async () => {
    const { closeAfterResponse } = await import("./index");
    const waited: Promise<unknown>[] = [];
    let closed = 0;
    closeAfterResponse(
      {
        db: {} as never,
        close: async () => {
          closed++;
        },
      },
      { waitUntil: (p) => waited.push(p) },
    );
    expect(waited).toHaveLength(1);
    await Promise.all(waited);
    expect(closed).toBe(1);
  });

  it("ctx が無くても、閉じ始める", async () => {
    const { closeAfterResponse } = await import("./index");
    let closed = 0;
    closeAfterResponse({
      db: {} as never,
      close: async () => {
        closed++;
      },
    });
    expect(closed).toBe(1);
  });

  it("DATABASE_URL があれば、問い合わせの無い道（health）でも 1 回だけ閉じる（接続は開かない）", async () => {
    const worker = (await import("./index")).default;
    const waited: Promise<unknown>[] = [];
    const env = {
      ANTHROPIC_API_KEY: "test-key",
      GITHUB_TOKEN: "test-token",
      SUPABASE_URL: "https://example.supabase.co",
      // つながらない場所。health は DB を使わないので、つなぎに行かない。
      DATABASE_URL: "postgres://user:pass@127.0.0.1:1/db",
      ALLOWED_ORIGIN: "http://localhost:5173",
    };
    const res = await worker.fetch(new Request("http://localhost/api/health"), env, {
      waitUntil: (p) => waited.push(p),
    });
    expect(res.status).toBe(200);
    expect(waited).toHaveLength(1);
    await Promise.all(waited);
  });

  it("DATABASE_URL が無ければ、開かず閉じず、503 misconfigured", async () => {
    const worker = (await import("./index")).default;
    const waited: Promise<unknown>[] = [];
    const res = await worker.fetch(
      new Request("http://localhost/api/health"),
      {},
      {
        waitUntil: (p) => waited.push(p),
      },
    );
    expect(res.status).toBe(503);
    expect(waited).toHaveLength(0);
  });
});
