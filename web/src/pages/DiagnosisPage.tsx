import type { Diagnosis, Notebook } from "@next-commit/shared";
import { useLatestDiagnosis, useNotebook, useSavePraise } from "@/api";
import { EvidenceList } from "@/components/EvidenceList";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** 取得に失敗したときの表示。message はそのまま出し、近くに「もう一度」を置く。 */
function ErrorMessage({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p>
        {title}：{message}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        もう一度
      </Button>
    </div>
  );
}

/** ほめ言葉 1 つと、その根拠、「ネタ帳に保存」ボタン。 */
function PraiseItem({
  diagnosis,
  praiseIndex,
  alreadySaved,
}: {
  diagnosis: Diagnosis;
  praiseIndex: number;
  alreadySaved: boolean;
}) {
  const praise = diagnosis.ai.praises[praiseIndex];
  const save = useSavePraise();
  if (!praise) return null;

  const evidenceById = new Map(diagnosis.evidences.map((evidence) => [evidence.id, evidence]));
  const saved = alreadySaved || save.isSuccess;

  return (
    <div className="flex flex-col gap-2">
      <p>{praise.text}</p>
      <EvidenceList evidences={praise.evidenceIds.flatMap((id) => evidenceById.get(id) ?? [])} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={saved || save.isPending}
          onClick={() => save.mutate({ diagnosisId: diagnosis.id, praiseIndex })}
        >
          {saved ? "保存済み" : save.isPending ? "保存中…" : "ネタ帳に保存"}
        </Button>
        {save.isError && (
          <span role="alert" className="flex items-center gap-2 text-sm">
            保存できませんでした：{save.error.message}
            <Button
              variant="outline"
              size="sm"
              onClick={() => save.mutate({ diagnosisId: diagnosis.id, praiseIndex })}
            >
              もう一度
            </Button>
          </span>
        )}
      </div>
    </div>
  );
}

/** ネタ帳に、この診断のこのほめ言葉がすでにあるか（診断の ID とほめ言葉の文で判定する）。 */
function isPraiseSaved(notebook: Notebook | undefined, diagnosis: Diagnosis, text: string) {
  return (
    notebook?.savedPraises.some(
      (item) => item.diagnosisId === diagnosis.id && item.praise.text === text,
    ) ?? false
  );
}

/** 診断の結果。上から、伸び → ほめ言葉 → 次にやること → 足りない所 → おすすめのイベント。 */
export function DiagnosisPage() {
  const { data: diagnosis, isPending, error, refetch } = useLatestDiagnosis();
  const { data: notebook } = useNotebook();

  if (isPending) return <p>読み込み中…</p>;
  if (error)
    return (
      <ErrorMessage
        title="診断の結果を取れませんでした"
        message={error.message}
        onRetry={() => refetch()}
      />
    );

  const eventById = new Map(diagnosis.eventCandidates.map((event) => [event.id, event]));

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">診断の結果</h1>

      <Card>
        <CardHeader>
          <CardTitle>
            {diagnosis.diff
              ? `レベル ${diagnosis.diff.previousLevel} → ${diagnosis.level.level}`
              : `レベル ${diagnosis.level.level}`}
          </CardTitle>
          {!diagnosis.diff && <p className="text-sm text-muted-foreground">初めての診断です</p>}
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>ほめた点</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {diagnosis.ai.praises.map((praise, index) => (
            <PraiseItem
              key={praise.text}
              diagnosis={diagnosis}
              praiseIndex={index}
              alreadySaved={isPraiseSaved(notebook, diagnosis, praise.text)}
            />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>次にやること</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal pl-5">
            {diagnosis.ai.nextActions.map((action) => (
              <li key={action.title}>
                <p className="font-medium">{action.title}</p>
                <p className="text-sm text-muted-foreground">{action.detail}</p>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>足りない所</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="list-disc pl-5">
            {diagnosis.ai.gaps.map((gap) => (
              <li key={gap.text}>{gap.text}</li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>おすすめのイベント</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="list-disc pl-5">
            {diagnosis.ai.recommendedEvents.map((recommended) => {
              const event = eventById.get(recommended.eventId);
              if (!event) return null;
              return (
                <li key={event.id}>
                  <a
                    href={event.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium underline"
                  >
                    {event.title}
                  </a>
                  <p className="text-sm text-muted-foreground">
                    {new Date(event.startsAt).toLocaleString("ja-JP")} ／ {recommended.reason}
                  </p>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}
