import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createDiagnosis,
  fetchLatestDiagnosis,
  fetchNotebook,
  fetchQuestions,
  savePraise,
} from "./client";
import { apiMode } from "./mode";

// 画面は、ここの use〜 だけを使う（fetch を画面に直接書かない）。

/** いちばん新しい診断の結果。 */
export function useLatestDiagnosis() {
  return useQuery({
    queryKey: ["diagnosis", "latest"],
    queryFn: fetchLatestDiagnosis,
    // 見本は一時的な失敗が無い。まだ診断していない（step=0）ときに、待たせず文を出す。
    ...(apiMode === "demo" ? { retry: false } : {}),
  });
}

/** 話せるネタ帳。 */
export function useNotebook() {
  return useQuery({ queryKey: ["notebook"], queryFn: fetchNotebook });
}

/** ほめた点をネタ帳に保存する。成功したら、ネタ帳の取得を新しくする。 */
export function useSavePraise() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: savePraise,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notebook"] }),
  });
}

/** AI の短い質問の一覧。 */
export function useQuestions() {
  return useQuery({ queryKey: ["questions"], queryFn: fetchQuestions });
}

/** 診断を作る。成功したら、いちばん新しい診断を差し替え、ネタ帳の取得を新しくする。 */
export function useCreateDiagnosis() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createDiagnosis,
    onSuccess: (diagnosis) => {
      queryClient.setQueryData(["diagnosis", "latest"], diagnosis);
      return queryClient.invalidateQueries({ queryKey: ["notebook"] });
    },
  });
}
