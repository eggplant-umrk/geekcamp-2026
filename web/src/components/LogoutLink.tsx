import { useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { apiMode } from "@/api/mode";
import { isSignedIn, signOut, tokenStore } from "@/auth";
import { clearDraft } from "@/lib/questionDraft";

/**
 * ログアウト。トークンを捨てて、取っておいた結果も消し、はじめへ戻る。
 * 本物のモード（api）でログインしているときだけ出す。見た目は小さな下線の文字。
 */
export function LogoutLink({ className }: { className: string }) {
  const queryClient = useQueryClient();
  const signedIn = useSyncExternalStore(tokenStore.subscribe, isSignedIn);
  if (apiMode !== "api" || !signedIn) return null;
  return (
    <button
      type="button"
      className={`${className} text-xs underline underline-offset-4`}
      onClick={() => {
        signOut();
        queryClient.clear();
        clearDraft();
        window.location.hash = "#/";
      }}
    >
      ログアウト
    </button>
  );
}
