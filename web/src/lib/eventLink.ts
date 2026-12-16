import type { ApiMode } from "@/api/mode";

/**
 * イベントの url を、押せるリンクにしてよいか。
 * 本物のモード（api）だけ。見本（demo・mock）の url は存在しないサイトなので、文字だけで出す。
 */
export function isEventLinkable(mode: ApiMode): boolean {
  return mode === "api";
}
