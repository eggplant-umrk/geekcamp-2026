import { useLatestDiagnosis } from "@/api";
import { EvidenceList } from "@/components/EvidenceList";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** 診断の結果。中身は仮で、見た目は作り込んでいない。 */
export function DiagnosisPage() {
  const { data: diagnosis, isPending, error } = useLatestDiagnosis();

  if (isPending) return <p>読み込み中…</p>;
  if (error) return <p role="alert">診断の結果を取れませんでした：{error.message}</p>;

  const evidenceById = new Map(diagnosis.evidences.map((evidence) => [evidence.id, evidence]));
  const eventById = new Map(diagnosis.eventCandidates.map((event) => [event.id, event]));

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">診断の結果</h1>
      <p>
        レベル {diagnosis.level.level}
        {diagnosis.diff ? `（前回はレベル ${diagnosis.diff.previousLevel}）` : "（初めての診断）"}
      </p>

      <Card>
        <CardHeader>
          <CardTitle>ほめた点</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {diagnosis.ai.praises.map((praise) => (
            <div key={praise.text}>
              <p>{praise.text}</p>
              <EvidenceList
                evidences={praise.evidenceIds.flatMap((id) => evidenceById.get(id) ?? [])}
              />
            </div>
          ))}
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
          <CardTitle>おすすめのイベント</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="list-disc pl-5">
            {diagnosis.ai.recommendedEvents.map((recommended) => {
              const event = eventById.get(recommended.eventId);
              if (!event) return null;
              return (
                <li key={event.id}>
                  <a href={event.url} className="font-medium underline">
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
