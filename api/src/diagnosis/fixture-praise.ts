import type { PraiseResult, PraiseWriter } from "../ai/praise";
import { validatePraiseOutput } from "../ai/praise";

/** 見本の書き手が、model 欄に入れる名前。 */
export const FIXTURE_PRAISE_MODEL = "fixture-praise-writer";

/**
 * Claude を呼ばない見本の書き手。決まった文で書く。
 * 根拠の先頭から最大 2 件をほめ（根拠 ID を引用）、次にやることを 1 個、
 * イベントは候補の先頭を最大 1 件すすめる。返す前に validatePraiseOutput を通す。
 * 根拠が 0 件のときは、ほめる点を作れないので ok: false を返す。
 */
export function createFixturePraiseWriter(): PraiseWriter {
  return {
    async writePraise(input): Promise<PraiseResult> {
      if (input.evidences.length === 0) {
        return { ok: false, reason: "根拠が 0 件で、ほめる点を作れない", attempts: 1 };
      }
      const praises = input.evidences.slice(0, 2).map((evidence) => ({
        text: `「${evidence.title}」に取り組んだ（${evidence.id}）のがよい。`,
        evidenceIds: [evidence.id],
      }));
      const first = input.eventCandidates[0];
      const raw = {
        praises,
        gaps: [],
        nextActions: [
          {
            title: "次のものを 1 つ作る",
            detail: `いまのレベルは ${input.level.level}。小さくてよいので、次の作品を 1 つ公開する。`,
          },
        ],
        recommendedEvents: first
          ? [{ eventId: first.id, reason: `「${first.title}」は、いまのレベルに合う。` }]
          : [],
      };
      const checked = validatePraiseOutput(raw, input, FIXTURE_PRAISE_MODEL);
      if (!checked.ok) {
        return { ok: false, reason: checked.problems.join(" / "), attempts: 1 };
      }
      return { ok: true, output: checked.output, attempts: 1 };
    },
  };
}
