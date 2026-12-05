import { useNotebook } from "@/api";
import { EvidenceList } from "@/components/EvidenceList";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

/** 話せるネタ帳。保存したほめ言葉の一覧。中身は仮で、見た目は作り込んでいない。 */
export function NotebookPage() {
  const { data: notebook, isPending, error } = useNotebook();

  if (isPending) return <p>読み込み中…</p>;
  if (error) return <p role="alert">ネタ帳を取れませんでした：{error.message}</p>;

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">話せるネタ帳</h1>
      {notebook.savedPraises.length === 0 ? (
        <p>保存したほめ言葉は、まだありません。</p>
      ) : (
        notebook.savedPraises.map((saved) => (
          <Card key={saved.id}>
            <CardHeader>
              <CardDescription>
                {new Date(saved.savedAt).toLocaleDateString("ja-JP")} に保存
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <p>{saved.praise.text}</p>
              <EvidenceList evidences={saved.evidences} />
            </CardContent>
          </Card>
        ))
      )}
    </section>
  );
}
