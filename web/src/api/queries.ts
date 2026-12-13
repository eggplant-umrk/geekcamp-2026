import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchLatestDiagnosis, fetchNotebook, savePraise } from "./client";

// 画面は、ここの use〜 だけを使う（fetch を画面に直接書かない）。

/** いちばん新しい診断の結果。 */
export function useLatestDiagnosis() {
  return useQuery({ queryKey: ["diagnosis", "latest"], queryFn: fetchLatestDiagnosis });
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
