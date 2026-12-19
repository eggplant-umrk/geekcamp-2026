import type { Diagnosis, Notebook } from "@next-commit/shared";
import { useCallback, useState } from "react";
import { useLatestDiagnosis, useNotebook, useSavePraise } from "@/api";
import { apiMode } from "@/api/mode";
import { Backdrop } from "@/components/Backdrop";
import { DiagnosisError, outlineAction } from "@/components/DiagnosisError";
import { EvidenceList } from "@/components/EvidenceList";
import { LevelUpSplash } from "@/components/LevelUpSplash";
import { RecoverAction } from "@/components/RecoverAction";
import { Reveal } from "@/components/Reveal";
import { Button } from "@/components/ui/button";
import { isEventLinkable } from "@/lib/eventLink";
import { formatEventWhen } from "@/lib/eventTime";
import { levelUpRepeatFor, shouldShowLevelUp } from "@/lib/levelUp";
import { NO_RECOMMENDED_EVENTS_MESSAGE, pickRecommendedEvents } from "@/lib/recommendedEvents";
import { safeHttpUrl } from "@/lib/safeUrl";

/** 線で囲んだだけのボタン（塗りも影も付けない）。 */
// 押しやすいように、どの幅でも高さを 44px 以上にする（発表で使う広い画面も含める）。
const quietButton = "min-h-11 bg-transparent shadow-none hover:bg-foreground/5";

/** 「ネタ帳に保存」ボタン。見た目はそのまま、押せる高さを 44px にする（広い画面でも）。 */
const saveButton = "min-h-11 bg-transparent shadow-none hover:bg-foreground/5";

/** 質問の画面へ戻るボタン。 */
function QuestionsLink({ children }: { children: string }) {
  return (
    <Button asChild variant="outline" className={quietButton}>
      <a href="#/questions">{children}</a>
    </Button>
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
    <Reveal className="flex flex-col gap-3 border-t border-signal/40 py-6 first:border-t-0 first:pt-0">
      <p className="text-sm font-bold tracking-widest text-signal-text tabular-nums">
        {String(praiseIndex + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
      </p>
      <p className="text-lg leading-snug font-bold sm:text-xl text-pretty">{praise.text}</p>
      <EvidenceList evidences={praise.evidenceIds.flatMap((id) => evidenceById.get(id) ?? [])} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          className={saveButton}
          disabled={saved || save.isPending}
          onClick={() => save.mutate({ diagnosisId: diagnosis.id, praiseIndex })}
        >
          {saved ? "保存済み" : save.isPending ? "保存中…" : "ネタ帳に保存"}
        </Button>
        {save.isError && (
          <span role="alert" className="flex items-center gap-2 text-sm">
            保存できませんでした：{save.error.message}
            <RecoverAction
              error={save.error}
              onRetry={() => save.mutate({ diagnosisId: diagnosis.id, praiseIndex })}
              className={outlineAction}
            />
          </span>
        )}
      </div>
    </Reveal>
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
  if (error) return <DiagnosisError error={error} onRetry={() => refetch()} />;

  return <DiagnosisView diagnosis={diagnosis} notebook={notebook} />;
}

function readStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function DiagnosisView({
  diagnosis,
  notebook,
}: {
  diagnosis: Diagnosis;
  notebook: Notebook | undefined;
}) {
  // 赤の演出を出すかは、開いた時点で一度だけ決める。出している間は、後ろの画面の動きを待つ。
  const [splash] = useState(() =>
    shouldShowLevelUp(
      diagnosis,
      readStorage(),
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      levelUpRepeatFor(apiMode),
    ),
  );
  const [playing, setPlaying] = useState(!splash);
  const startPlaying = useCallback(() => setPlaying(true), []);

  const recommendedEvents = pickRecommendedEvents(diagnosis);
  const level = diagnosis.level.level;
  const diff = diagnosis.diff;
  const change = diff ? diff.levelChange : 0;
  const changeText = change > 0 ? `+${change}` : change === 0 ? "±0" : `${change}`;

  return (
    <section className="flex flex-col gap-12">
      <Backdrop />
      {splash && <LevelUpSplash diagnosis={diagnosis} onLeave={startPlaying} />}
      <h1 className="sr-only">診断の結果</h1>

      {/* レベルの数字が主役。画面の幅いっぱいに大きく、下からせり上がる。上を少しはみ出させる。箱の上は帯の下のふちにぴったり付け（-mt-10）、見える位置は pt-4 で今までどおりにする。 */}
      <div className="relative left-1/2 -mt-10 w-screen -translate-x-1/2 overflow-hidden px-4 pt-4">
        <span className="sr-only">レベル {level}</span>
        <p
          aria-hidden="true"
          className={`-mt-[0.06em] text-[min(44vw,48vh)] font-black leading-[0.8] tracking-tighter ${
            playing ? "anim-rise" : "invisible"
          }`}
        >
          Lv{level}
        </p>
      </div>
      <p className="-mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {diff ? (
          <>
            <span className="text-base font-bold text-foreground/70">
              前回 Lv{diff.previousLevel} から
            </span>
            <span
              className={`inline-block origin-bottom-left text-6xl font-black leading-none tracking-tighter text-signal ${
                playing ? "anim-pop" : "invisible"
              }`}
            >
              {changeText}
            </span>
          </>
        ) : (
          <span className="text-lg font-black tracking-widest text-signal">初めての診断です</span>
        )}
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
            <Reveal
              as="li"
              key={action.title}
              className="flex gap-4 border-t border-signal/40 py-4 first:border-t-0 first:pt-0"
            >
              <span className="text-sm font-bold tracking-widest text-signal-text tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div>
                <p className="text-base font-bold sm:text-lg phrase">{action.title}</p>
                <p className="mt-1 text-sm text-muted-foreground text-pretty">{action.detail}</p>
              </div>
            </Reveal>
          ))}
        </ol>
      </Block>

      <Block title="足りない所">
        <ul className="flex flex-col">
          {diagnosis.ai.gaps.map((gap) => (
            <Reveal
              as="li"
              key={gap.text}
              className="border-t border-signal/40 py-4 first:border-t-0 first:pt-0"
            >
              <span className="block text-base text-pretty">{gap.text}</span>
            </Reveal>
          ))}
        </ul>
      </Block>

      <Block title="おすすめのイベント">
        {/* 0 件は失敗ではない。読み込み中と失敗は、この画面の上（DiagnosisPage）で別に出す。 */}
        {recommendedEvents.length === 0 ? (
          <p className="text-base text-muted-foreground">{NO_RECOMMENDED_EVENTS_MESSAGE}</p>
        ) : (
          <ul className="flex flex-col">
            {recommendedEvents.map(({ event, reason }) => {
              // http と https だけをリンクにする（それ以外は文字だけで出す）。
              const href = isEventLinkable(apiMode) ? safeHttpUrl(event.url) : null;
              // 始まっているものは締切を出す。締切も無ければ日付は出さない。
              const when = formatEventWhen(event, Date.now());
              return (
                <Reveal
                  as="li"
                  key={event.id}
                  className="border-t border-signal/40 py-4 first:border-t-0 first:pt-0"
                >
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="-my-3 inline-block py-3 text-base font-bold underline underline-offset-4 sm:text-lg"
                    >
                      {event.title}
                    </a>
                  ) : (
                    <span className="text-base font-bold sm:text-lg">{event.title}</span>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {when ? `${when} ／ ${reason}` : reason}
                  </p>
                </Reveal>
              );
            })}
          </ul>
        )}
      </Block>

      <div className="flex justify-center">
        <QuestionsLink>もう一度診断する</QuestionsLink>
      </div>
    </section>
  );
}

/** 見出し（小さく、赤い線の上に）と中身。余白を多くとる。 */
function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6 border-t-2 border-signal pt-3">
      <h2 className="text-xl font-black tracking-wide sm:text-2xl">{title}</h2>
      {children}
    </div>
  );
}
