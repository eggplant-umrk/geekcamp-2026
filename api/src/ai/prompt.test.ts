import { type Diagnosis, DiagnosisSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import example from "../../../shared/examples/some-activity.json";
import { buildPromptPayload, buildUserPrompt } from "./prompt";

const diagnosis: Diagnosis = DiagnosisSchema.parse(example);
const input = {
  evidences: diagnosis.evidences,
  level: diagnosis.level,
  diff: diagnosis.diff,
  eventCandidates: diagnosis.eventCandidates,
};

describe("AI に渡す JSON", () => {
  it("ほめる文に使わない項目（url・repoFullName・questionId・ruleVersion など）を落とす", () => {
    const text = JSON.stringify(buildPromptPayload(input));
    for (const key of [
      '"url"',
      '"repoFullName"',
      '"questionId"',
      '"ruleVersion"',
      '"previousDiagnosisId"',
      '"sourceEventId"',
      '"fetchedAt"',
    ]) {
      expect(text).not.toContain(key);
    }
  });

  it("根拠 ID とイベント ID は、すべて残す", () => {
    const payload = buildPromptPayload(input);
    expect(payload.evidences.map((evidence) => evidence.id)).toEqual(
      input.evidences.map((evidence) => evidence.id),
    );
    expect(payload.eventCandidates.map((event) => event.id)).toEqual(
      input.eventCandidates.map((event) => event.id),
    );
  });

  it("レベルの数と数えた数は残す", () => {
    const payload = buildPromptPayload(input);
    expect(payload.level).toEqual({ level: input.level.level, counts: input.level.counts });
  });

  it("JSON は字下げなしで 1 行にする", () => {
    const json = buildUserPrompt(input)
      .split("\n")
      .find((line) => line.startsWith("{"));
    expect(json).toBe(JSON.stringify(buildPromptPayload(input)));
  });

  it("前回の間違いがあれば、後ろに足す", () => {
    expect(buildUserPrompt(input, ["実在しない根拠 ID: ev_x"])).toContain(
      "- 実在しない根拠 ID: ev_x",
    );
  });
});
