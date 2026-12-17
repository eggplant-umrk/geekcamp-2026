import { ErrorResponseSchema } from "@next-commit/shared";

// 診断の要求が「落ちた」ときに、自動で送り直す決まり（純粋な部分）。
// 落ちた＝api が答えを作る前に止まった。例：Cloudflare の CPU の上限（Error 1102 などの 503）・つながらない。
// api が決まった形のエラー（429・502 の ai_failed など）を返したときは、落ちたのではないので送り直さない
// （送り直しても同じ答えになるか、回数を使うだけのため）。

/** 送り直しの段階。待ち時間の画面に、いま本当にしていることを出すのに使う。 */
export type SendStage = "sending" | "retrying" | "fallback";

/** 1 回ぶんの送り方。stage は、この送り方をしている間の段階。 */
export interface SendStep {
  stage: SendStage;
  send: () => Promise<Response>;
}

/** 返事が「落ちた」ものか。5xx で、api の決まったエラーの形（JSON）ではないもの。 */
export async function isPlatformFailure(response: Response): Promise<boolean> {
  if (response.status < 500) return false;
  try {
    const parsed = ErrorResponseSchema.safeParse(await response.clone().json());
    return !parsed.success;
  } catch {
    // JSON ではない返事（Cloudflare のエラーの HTML など）。
    return true;
  }
}

/** つながらなかった・返事を読めなかったときに投げる。 */
export class SendFailedError extends Error {
  constructor() {
    super("send_failed");
    this.name = "SendFailedError";
  }
}

/**
 * 送り方を順に試す。落ちた（つながらない・isPlatformFailure）ら次へ進む。
 * 最後の送り方の返事は、落ちていてもそのまま返す（今のエラーの画面を出すため）。
 * 最後の送り方でもつながらなければ SendFailedError を投げる。
 */
export async function sendWithRecovery(
  steps: readonly SendStep[],
  onStage: (stage: SendStage) => void = () => {},
): Promise<Response> {
  for (const [index, step] of steps.entries()) {
    const last = index === steps.length - 1;
    onStage(step.stage);
    let response: Response;
    try {
      response = await step.send();
    } catch {
      if (last) throw new SendFailedError();
      continue;
    }
    if (last || !(await isPlatformFailure(response))) return response;
  }
  throw new SendFailedError();
}

/** 要求ごとの ID（送り直しても同じものを付ける）。api は同じ ID の要求を 2 回数えない。 */
export function newRequestId(): string {
  return crypto.randomUUID();
}
