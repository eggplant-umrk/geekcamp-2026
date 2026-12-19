import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiError } from "../api/errors";
import { RecoverAction } from "./RecoverAction";

const render = (error: unknown, onQuestionsPage = false) =>
  renderToStaticMarkup(
    <RecoverAction
      error={error}
      onRetry={() => {}}
      className="btn"
      onQuestionsPage={onQuestionsPage}
    />,
  );

describe("エラーのあとの次の一手", () => {
  it("no_evidence は「質問に戻る」と短い案内を出し、「もう一度」は出さない", () => {
    const html = render(new ApiError("根拠なし", 422, "no_evidence"));
    expect(html).toContain('href="#/questions"');
    expect(html).toContain("質問に戻る");
    expect(html).toContain("質問に答えるか、公開リポジトリを 1 つ作ると診断できます");
    expect(html).not.toContain("もう一度");
  });

  it("no_evidence を質問の画面で出すときは、案内だけでリンクは出さない", () => {
    const html = render(new ApiError("根拠なし", 422, "no_evidence"), true);
    expect(html).toContain("質問に答えるか、公開リポジトリを 1 つ作ると診断できます");
    expect(html).not.toContain("<a");
    expect(html).not.toContain("<button");
  });

  it("forbidden_login は「名前を直す」", () => {
    const html = render(new ApiError("だめ", 403, "forbidden_login"));
    expect(html).toContain('href="#/questions"');
    expect(html).toContain("名前を直す");
    expect(html).not.toContain("もう一度");
  });

  it.each(["rate_limited", "rate_limited_hourly"] as const)(
    "%s はボタンもリンクも出さない",
    (code) => {
      const html = render(new ApiError("待って", 429, code));
      expect(html).toBe("");
    },
  );

  it.each(["invalid_answers", "invalid_request"] as const)("%s は「質問に戻る」", (code) => {
    const html = render(new ApiError("直して", 400, code));
    expect(html).toContain('href="#/questions"');
    expect(html).toContain("質問に戻る");
    expect(html).not.toContain("もう一度");
  });

  it("質問の画面では、forbidden_login と invalid_answers も自分へのリンクを出さない", () => {
    expect(render(new ApiError("だめ", 403, "forbidden_login"), true)).toBe("");
    expect(render(new ApiError("直して", 400, "invalid_answers"), true)).toBe("");
  });

  it("401 は今までどおり「はじめへ戻る」", () => {
    const html = render(new ApiError("ログインしてください。", 401, "unauthorized"));
    expect(html).toContain('href="#/"');
    expect(html).toContain("はじめへ戻る");
    expect(html).not.toContain("もう一度");
  });

  it.each(["github_unavailable", "ai_failed", "ai_invalid", "internal_error"] as const)(
    "%s は「もう一度」のまま",
    (code) => {
      const html = render(new ApiError("失敗", 502, code));
      expect(html).toContain("<button");
      expect(html).toContain("もう一度");
    },
  );

  it("code なしの通信の失敗は「もう一度」", () => {
    expect(render(new Error("network"))).toContain("もう一度");
    expect(render(new ApiError("通信", 0))).toContain("もう一度");
  });
});
