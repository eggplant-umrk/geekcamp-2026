import { useSyncExternalStore } from "react";
import type { SendStage } from "./resend";

// 診断の要求を、いまどの段階で送っているか（送っている・送り直している）。
// client.ts が書き、待ち時間の画面（WaitingScreen）が読む。

let stage: SendStage = "sending";
const listeners = new Set<() => void>();

/** 段階を変える。 */
export function setSendStage(next: SendStage): void {
  if (stage === next) return;
  stage = next;
  for (const listener of listeners) listener();
}

/** 今の段階。 */
export function getSendStage(): SendStage {
  return stage;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 今の段階を読む（変わると描き直す）。 */
export function useSendStage(): SendStage {
  return useSyncExternalStore(subscribe, getSendStage, getSendStage);
}
