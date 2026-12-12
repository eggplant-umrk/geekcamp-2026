import {
  DiagnosisSchema,
  EventSchema,
  NotebookSchema,
  type SavedPraise,
} from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import notebookExample from "../../../shared/examples/notebook.json";
import someActivity from "../../../shared/examples/some-activity.json";
import { connpassToEvents } from "../events/connpass";
import connpassFixture from "../fixtures/connpass-events.json";
import {
  diagnosisToRow,
  eventToRow,
  rowsToNotebook,
  rowToDiagnosis,
  rowToEvent,
  rowToSavedPraise,
  savedPraiseToRow,
} from "./rows";

const diagnosis = DiagnosisSchema.parse(someActivity);
const notebook = NotebookSchema.parse(notebookExample);
const events = connpassToEvents(connpassFixture, "2026-12-13T03:00:00+09:00").map((event) =>
  EventSchema.parse(event),
);

describe("診断の行", () => {
  it("行にして戻すと同じになり、検索用の列は body から写される", () => {
    const row = diagnosisToRow(diagnosis);
    expect(row.id).toBe(diagnosis.id);
    expect(row.userId).toBe(diagnosis.userId);
    expect(row.level).toBe(diagnosis.level.level);
    expect(row.ruleVersion).toBe(diagnosis.level.ruleVersion);
    expect(row.createdAt).toEqual(new Date(diagnosis.createdAt));
    expect(rowToDiagnosis(row)).toEqual(diagnosis);
  });

  it("壊れた body は Schema で弾く", () => {
    const row = diagnosisToRow(diagnosis);
    expect(() => rowToDiagnosis({ body: { ...diagnosis, schemaVersion: 2 } })).toThrow();
    expect(() => rowToDiagnosis({ body: { ...row.body, extra: 1 } })).toThrow();
    expect(() => rowToDiagnosis({ body: null })).toThrow();
  });

  it("実在しない根拠 ID を引用した body は弾く", () => {
    const broken = structuredClone(diagnosis);
    const praise = broken.ai.praises[0];
    if (!praise) throw new Error("見本にほめる点が無い");
    praise.evidenceIds = ["ev_not_exist"];
    expect(() => rowToDiagnosis({ body: broken })).toThrow();
  });
});

describe("保存したほめ言葉の行", () => {
  const first = notebook.savedPraises[0];
  if (!first) throw new Error("見本のネタ帳が空");

  it("行にして戻すと同じになる", () => {
    const row = savedPraiseToRow(notebook.userId, first);
    expect(row.userId).toBe(notebook.userId);
    expect(row.diagnosisId).toBe(first.diagnosisId);
    expect(row.savedAt).toEqual(new Date(first.savedAt));
    expect(rowToSavedPraise(row)).toEqual(first);
  });

  it("壊れた body は Schema で弾く", () => {
    const broken: SavedPraise = { ...first, praise: { ...first.praise, evidenceIds: ["ev_none"] } };
    expect(() => rowToSavedPraise({ body: broken })).toThrow();
  });
});

describe("ネタ帳", () => {
  it("行の一覧から組み立てると、もとのネタ帳と同じになる", () => {
    const rows = notebook.savedPraises.map((saved) => savedPraiseToRow(notebook.userId, saved));
    expect(rowsToNotebook(notebook.userId, rows)).toEqual(notebook);
  });

  it("行が無ければ空のネタ帳", () => {
    expect(rowsToNotebook(notebook.userId, [])).toEqual({
      schemaVersion: 1,
      userId: notebook.userId,
      savedPraises: [],
    });
  });

  it("壊れた行が混ざっていたら弾く", () => {
    expect(() => rowsToNotebook(notebook.userId, [{ body: { id: "x" } }])).toThrow();
  });
});

describe("イベントの行", () => {
  it("行にして戻すと同じになり、検索用の列は body から写される", () => {
    expect(events.length).toBeGreaterThan(0);
    for (const event of events) {
      const row = eventToRow(event);
      expect(row.source).toBe(event.source);
      expect(row.sourceEventId).toBe(event.sourceEventId);
      expect(row.difficulty).toBe(event.difficulty);
      expect(row.startsAt).toEqual(new Date(event.startsAt));
      expect(row.fetchedAt).toEqual(new Date(event.fetchedAt));
      expect(rowToEvent(row)).toEqual(event);
    }
  });

  it("壊れた body は Schema で弾く", () => {
    const event = events[0];
    if (!event) throw new Error("見本のイベントが無い");
    expect(() => rowToEvent({ body: { ...event, url: "not a url" } })).toThrow();
    expect(() => rowToEvent({ body: { ...event, source: "other" } })).toThrow();
  });
});
