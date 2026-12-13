// 1 人 1 時間あたりの「診断の要求」の回数の上限。
// Claude を呼ぶ前に終わる要求（根拠が 0 件の 422・GitHub の 502）も数える。共有の GITHUB_TOKEN を守るため。
// ai/praise.ts の UsageLimiter（Claude の呼び出しの 1 日の回数）とは別のもの。

/** 1 人 1 時間あたりの診断の要求の上限（仮）。値は docs/numbers.md と同じにする。 */
export const HOURLY_DIAGNOSIS_LIMIT = 20;

export interface DiagnosisRequestLimiter {
  /** 1 回ぶん数えて、上限の内なら true。上限なら数えずに false。 */
  tryConsume(userId: string): boolean | Promise<boolean>;
}

/** 日本時間の 1 時間の枠（例：2026-12-13T09）。UTC の 00 分で変わる（日本は +9 時間で、分は同じ）。 */
export function jstHour(date: Date): string {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 13);
}

/** メモリで持つ上限。再起動すると消える。枠は now（時計の関数）から決める。 */
export function createMemoryDiagnosisRequestLimiter(options: {
  now: () => Date;
  limitPerHour?: number;
}): DiagnosisRequestLimiter {
  const limit = options.limitPerHour ?? HOURLY_DIAGNOSIS_LIMIT;
  const used = new Map<string, number>();
  return {
    tryConsume(userId) {
      const key = `${jstHour(options.now())}:${userId}`;
      const count = used.get(key) ?? 0;
      if (count >= limit) return false;
      used.set(key, count + 1);
      return true;
    },
  };
}
