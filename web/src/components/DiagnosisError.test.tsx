import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiError } from "../api/errors";
import { DiagnosisError } from "./DiagnosisError";

const render = (error: Error) =>
  renderToStaticMarkup(<DiagnosisError error={error} onRetry={() => {}} />);

describe("診断の結果を取れなかったときの画面", () => {
  it("404（not_found）は、エラーではなく「まだ診断していません」と、質問へ行く「診断する」を出す", () => {
    const html = render(new ApiError("見つかりませんでした。", 404, "not_found"));
    expect(html).toContain("まだ診断していません");
    expect(html).toContain('href="#/questions"');
    expect(html).toContain("診断する");
    expect(html).not.toContain("取れませんでした");
    expect(html).not.toContain("見つかりませんでした。");
  });

  it("ほかのエラーは、ApiError の message をそのまま出し、「もう一度」を置く", () => {
    const html = render(new ApiError("AI の呼び出しに失敗しました。", 502, "ai_failed"));
    expect(html).toContain("取れませんでした：AI の呼び出しに失敗しました。");
    expect(html).toContain("もう一度");
    expect(html).not.toContain("まだ診断していません");
  });

  it("待つしかない 429 は、message だけ出し、「もう一度」は置かない", () => {
    const html = render(new ApiError("今日の診断はここまでです。", 429, "rate_limited"));
    expect(html).toContain("取れませんでした：今日の診断はここまでです。");
    expect(html).not.toContain("もう一度");
  });

  it("401（ログインが切れた）は、「もう一度」の代わりに、はじめへ戻る道を出す", () => {
    const html = render(new ApiError("ログインしてください。", 401, "unauthorized"));
    expect(html).toContain("ログインしてください。");
    expect(html).toContain('href="#/"');
    expect(html).toContain("はじめへ戻る");
    expect(html).not.toContain("もう一度");
  });
});
