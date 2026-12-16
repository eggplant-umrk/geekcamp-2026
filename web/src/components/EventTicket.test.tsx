import type { Event } from "@next-commit/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EventTicket } from "./EventTicket";

const event: Event = {
  id: "evt_1",
  source: "connpass",
  sourceEventId: "1",
  title: "学生向け LT 会",
  url: "https://example.com/e/1",
  startsAt: "2026-12-21T13:00:00+09:00",
  endsAt: null,
  format: "hybrid",
  place: null,
  tags: [],
  difficulty: "beginner",
  fetchedAt: "2026-12-10T00:00:00+09:00",
};

describe("イベントのチケット", () => {
  it("本物のモードでは、新しいタブで開く「申し込む」リンクを出す", () => {
    const html = renderToStaticMarkup(<EventTicket event={event} reason="理由" linkable />);
    expect(html).toContain('href="https://example.com/e/1"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain("12.21 MON 13:00");
  });

  it("見本のモードでは、存在しない url を押せるリンクにしない", () => {
    const html = renderToStaticMarkup(<EventTicket event={event} reason="理由" linkable={false} />);
    expect(html).not.toContain("href=");
    expect(html).toContain("申し込む");
  });
});
