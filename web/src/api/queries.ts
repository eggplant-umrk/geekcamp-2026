import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createDiagnosis,
  fetchLatestDiagnosis,
  fetchNotebook,
  fetchQuestions,
  savePraise,
} from "./client";
import { shouldRetry } from "./errors";
import { apiMode } from "./mode";

/** 取り直しの決まり。見本は一時的な失敗が無いので取り直さない。 */
const retry = apiMode === "demo" ? false : shouldRetry;

// 画面は、ここの use〜 だけを使う（fetch を画面に直接書かない）。

/** いちばん新しい診断の結果。 */
export function useLatestDiagnosis() {
  return useQuery({
    queryKey: ["diagnosis", "latest"],
    queryFn: fetchLatestDiagnosis,
    retry,
  });
}

/** 話せるネタ帳。 */
export function useNotebook() {
  return useQuery({ queryKey: ["notebook"], queryFn: fetchNotebook, retry });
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
  return useQuery({ queryKey: ["questions"], queryFn: fetchQuestions, retry });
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
