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
