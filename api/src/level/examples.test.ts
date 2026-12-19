import type { Diagnosis } from "@next-commit/shared";
import { DiagnosisSchema, EvidenceSchema } from "@next-commit/shared";
import { describe, expect, it } from "vitest";
import answersOnly from "../../../shared/examples/answers-only.json";
import brokenExample from "../../../shared/examples/broken-unknown-evidence-id.json";
import freshmanEmpty from "../../../shared/examples/freshman-empty.json";
import someActivity from "../../../shared/examples/some-activity.json";
import freshmanDemo from "../../../web/src/demo/freshman.json";
import sophomoreDemo from "../../../web/src/demo/sophomore.json";
import mockDiagnosis from "../../../web/src/mocks/diagnosis.json";
import { computeDiff, computeLevel, countActivity, LEVEL_RULE_VERSION } from "./level";

// 手で書いた見本の診断（web/src/demo・web/src/mocks・shared/examples）が、
// 今のレベルの規則（level.ts）で数えた結果と合っているかを確かめる。
// 見本のレベル・数・差分は手で書くので、規則を変えたらここで気づけるようにする。

interface Sample {
  name: string;
  value: unknown;
  /** 差分の確かめに使う前回の診断。見本の中に前回があるときだけ入れる。 */
  previous: unknown;
}

const samples: Sample[] = [
  ...freshmanDemo.diagnoses.map((value, index, all) => ({
    name: `web/src/demo/freshman.json の ${index + 1} 回目`,
    value,
    previous: all[index - 1] ?? null,
  })),
  ...sophomoreDemo.diagnoses.map((value, index, all) => ({
    name: `web/src/demo/sophomore.json の ${index + 1} 回目`,
    value,
    previous: all[index - 1] ?? null,
  })),
  { name: "web/src/mocks/diagnosis.json", value: mockDiagnosis, previous: null },
  { name: "shared/examples/some-activity.json", value: someActivity, previous: null },
  { name: "shared/examples/freshman-empty.json", value: freshmanEmpty, previous: null },
  { name: "shared/examples/answers-only.json", value: answersOnly, previous: null },
  // わざと壊した見本：実在しない根拠 ID を引用しているだけで、レベルの数え方は正しく保つ。
  // 形が弾かれること自体は、下で別に確かめる。
  { name: "shared/examples/broken-unknown-evidence-id.json", value: brokenExample, previous: null },
];

/** レベル・根拠・差分だけを取り出す（壊れた見本は DiagnosisSchema を通らないため）。 */
function parts(value: unknown) {
  const v = value as Pick<Diagnosis, "id" | "level" | "diff" | "evidences">;
  const evidences = EvidenceSchema.array().parse(v.evidences);
  return { id: v.id, level: v.level, diff: v.diff, evidences };
}

describe("手で書いた見本が、レベルの規則と合っている", () => {
  for (const sample of samples) {
    const p = parts(sample.value);
    describe(sample.name, () => {
      it("(a) counts が、根拠から数えた数と同じ", () => {
        expect(p.level.counts).toEqual(countActivity(p.evidences));
      });

      it("(b) level が、数から決めたレベルと同じ", () => {
        expect(p.level.level).toBe(computeLevel(p.level.counts).level);
      });

      it("(c) ruleVersion が、今の規則の版と同じ", () => {
        expect(p.level.ruleVersion).toBe(LEVEL_RULE_VERSION);
      });

      if (sample.previous) {
        it("前回の診断との差分が、computeDiff と同じ", () => {
          const before = parts(sample.previous);
          const expected = computeDiff(
            { level: p.level, evidences: p.evidences },
            {
              diagnosisId: before.id,
              level: before.level,
              evidenceIds: before.evidences.map((e) => e.id),
            },
          );
          expect(p.diff).toEqual(expected);
        });
      }
    });
  }

  it("壊れた見本は DiagnosisSchema に通らない（目的どおり）", () => {
    expect(DiagnosisSchema.safeParse(brokenExample).success).toBe(false);
  });
});

describe("前回の診断が見本の中に無い見本の差分", () => {
  // some-activity.json と web/src/mocks/diagnosis.json の前回は、別のファイルには無い。
  // 前回の根拠を「今回の根拠から、新しい根拠を除いたもの」と決めて、差分が合うことを確かめる。
  for (const [name, value] of [
    ["shared/examples/some-activity.json", someActivity],
    ["web/src/mocks/diagnosis.json", mockDiagnosis],
  ] as const) {
    it(`${name}：前回のレベルと差分が、規則どおり`, () => {
      const p = parts(value);
      const newIds = new Set(p.diff?.newEvidenceIds ?? []);
      const beforeEvidences = p.evidences.filter((e) => !newIds.has(e.id));
      const before = computeLevel(countActivity(beforeEvidences));
      expect(p.diff?.previousLevel).toBe(before.level);
      const expected = computeDiff(
        { level: p.level, evidences: p.evidences },
        {
          diagnosisId: p.diff?.previousDiagnosisId ?? "",
          level: before,
          evidenceIds: beforeEvidences.map((e) => e.id),
        },
      );
      expect(p.diff).toEqual(expected);
    });
  }
});

describe("1 年生と 2 年生の見本の並び", () => {
  it("1 年生は Lv1 → Lv2 → Lv3、2 年生は Lv3 → Lv4", () => {
    expect(freshmanDemo.diagnoses.map((d) => d.level.level)).toEqual([1, 2, 3]);
    expect(sophomoreDemo.diagnoses.map((d) => d.level.level)).toEqual([3, 4]);
  });
});
