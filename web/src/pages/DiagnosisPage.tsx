import type { Diagnosis, Notebook } from "@next-commit/shared";
import { useLatestDiagnosis, useNotebook, useSavePraise } from "@/api";
import { EvidenceList } from "@/components/EvidenceList";
import { LevelUpSplash } from "@/components/LevelUpSplash";
import { Button } from "@/components/ui/button";

/** 線で囲んだだけのボタン（塗りも影も付けない）。 */
const quietButton = "bg-transparent shadow-none hover:bg-foreground/5";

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
      <Button variant="outline" size="sm" className={quietButton} onClick={onRetry}>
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
  total,
}: {
  diagnosis: Diagnosis;
  praiseIndex: number;
  alreadySaved: boolean;
  total: number;
}) {
  const praise = diagnosis.ai.praises[praiseIndex];
  const save = useSavePraise();
  if (!praise) return null;

  const evidenceById = new Map(diagnosis.evidences.map((evidence) => [evidence.id, evidence]));
  const saved = alreadySaved || save.isSuccess;

  return (
    <div className="flex flex-col gap-3 border-t py-6 first:border-t-0 first:pt-0">
      <p className="text-xs tracking-widest text-muted-foreground tabular-nums">
        {String(praiseIndex + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
      </p>
      <p className="text-base leading-relaxed">{praise.text}</p>
      <EvidenceList evidences={praise.evidenceIds.flatMap((id) => evidenceById.get(id) ?? [])} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          className={quietButton}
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
              className={quietButton}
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
  const level = diagnosis.level.level;
  const diff = diagnosis.diff;
  const change = diff ? diff.levelChange : 0;

  return (
    <section className="flex flex-col gap-12">
      <LevelUpSplash diagnosis={diagnosis} />
      <h1 className="sr-only">診断の結果</h1>

      {/* レベルの数字が主役。画面の幅いっぱいに大きく出し、上を少しはみ出させる。 */}
      <div className="relative left-1/2 -mt-6 w-screen -translate-x-1/2 overflow-hidden px-4">
        <span className="sr-only">レベル {level}</span>
        <p
          aria-hidden="true"
          className="-mt-[0.06em] text-[min(44vw,48vh)] font-black leading-[0.8] tracking-tighter"
        >
          Lv{level}
        </p>
      </div>
      <p className="-mt-8 text-sm text-muted-foreground">
        {diff
          ? `Lv${diff.previousLevel} → 前回から ${change > 0 ? `+${change}` : change === 0 ? "±0" : change}`
          : "初めての診断です"}
      </p>

      <Block title="ほめた点">
        {diagnosis.ai.praises.map((praise, index) => (
          <PraiseItem
            key={praise.text}
            diagnosis={diagnosis}
            praiseIndex={index}
            total={diagnosis.ai.praises.length}
            alreadySaved={isPraiseSaved(notebook, diagnosis, praise.text)}
          />
        ))}
      </Block>

      <Block title="次にやること">
        <ol className="flex flex-col">
          {diagnosis.ai.nextActions.map((action, index) => (
            <li key={action.title} className="flex gap-4 border-t py-4 first:border-t-0 first:pt-0">
              <span className="text-xs tracking-widest text-muted-foreground tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div>
                <p className="font-bold">{action.title}</p>
                <p className="text-sm text-muted-foreground">{action.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </Block>

      <Block title="足りない所">
        <ul className="flex flex-col">
          {diagnosis.ai.gaps.map((gap) => (
            <li key={gap.text} className="border-t py-4 first:border-t-0 first:pt-0">
              {gap.text}
            </li>
          ))}
        </ul>
      </Block>

      <Block title="おすすめのイベント">
        <ul className="flex flex-col">
          {diagnosis.ai.recommendedEvents.map((recommended) => {
            const event = eventById.get(recommended.eventId);
            if (!event) return null;
            return (
              <li key={event.id} className="border-t py-4 first:border-t-0 first:pt-0">
                <a
                  href={event.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold underline underline-offset-4"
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
      </Block>
    </section>
  );
}

/** 見出し（小さく、線の上に）と中身。余白を多くとる。 */
function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6 border-t border-foreground pt-3">
      <h2 className="text-xs font-bold tracking-widest">{title}</h2>
      {children}
    </div>
  );
}
