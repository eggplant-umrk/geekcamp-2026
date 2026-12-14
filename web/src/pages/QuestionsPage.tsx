import { ANSWER_TEXT_MAX_LENGTH, type Question } from "@next-commit/shared";
import { type FormEvent, useState } from "react";
import { useCreateDiagnosis, useQuestions } from "@/api";
import { lineButton } from "@/components/DarkLayout";
import { WaitingScreen } from "@/components/WaitingScreen";
import { dropCurtain } from "@/lib/curtain";
import { buildDiagnosisRequest, type QuestionForm } from "@/lib/diagnosisRequest";

const field =
  "w-full rounded-sm border border-white/30 bg-black/40 px-3 py-2 text-base text-white placeholder:text-white/30 focus:border-white focus:outline-none";

const lightButton =
  "rounded-sm border border-foreground/60 px-5 py-2.5 text-sm font-bold transition-colors hover:bg-foreground/5";

function showDiagnosis() {
  dropCurtain();
  window.location.hash = "#/diagnosis";
}

/** 問い 1 つ。選ぶ問いは、もう一度押すと外れる。どれも飛ばせる。 */
function QuestionField({
  question,
  value,
  onChange,
}: {
  question: Question;
  value: string;
  onChange: (value: string) => void;
}) {
  if (question.answerType === "text") {
    return (
      <label className="flex flex-col gap-3">
        <span className="font-bold">{question.text}</span>
        <input
          className={field}
          value={value}
          maxLength={ANSWER_TEXT_MAX_LENGTH}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    );
  }
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-3 font-bold">{question.text}</legend>
      <div className="flex flex-wrap gap-2">
        {question.choices.map((choice) => (
          <button
            key={choice}
            type="button"
            aria-pressed={value === choice}
            onClick={() => onChange(value === choice ? "" : choice)}
            className="rounded-sm border border-white/40 px-3 py-2 text-sm transition-colors hover:border-white aria-pressed:border-white aria-pressed:bg-white aria-pressed:text-black"
          >
            {choice}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * 質問に答える画面。「診断する」を押すと、同じ画面の中で待ち時間に変わる
 * （入力はこの部品が持ち続けるので、失敗して戻っても消えない）。
 */
export function QuestionsPage() {
  const questions = useQuestions();
  const create = useCreateDiagnosis();
  const [form, setForm] = useState<QuestionForm>({
    githubLogin: "",
    extraInterests: "",
    answers: {},
  });
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState("");

  if (waiting) {
    // 失敗したら暗い画面から抜けて、明るい画面でエラーの文を出す。赤は使わない（お祝いの色なので）。
    if (create.isError) {
      return (
        <div
          role="alert"
          className="fixed inset-0 z-20 flex flex-col items-center justify-center gap-6 bg-background px-5 text-center text-foreground [color-scheme:light]"
        >
          <p className="max-w-md font-bold">{create.error.message}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              className={lightButton}
              onClick={() => create.variables && create.mutate(create.variables)}
            >
              もう一度
            </button>
            <button
              type="button"
              className={lightButton}
              onClick={() => {
                create.reset();
                setWaiting(false);
              }}
            >
              質問に戻る
            </button>
          </div>
        </div>
      );
    }
    return <WaitingScreen done={create.isSuccess} onComplete={showDiagnosis} />;
  }

  if (questions.isPending) return <p className="text-center text-white/60">読み込み中…</p>;
  if (questions.error) {
    return (
      <div role="alert" className="flex flex-col items-center gap-6 text-center">
        <p>質問を取れませんでした：{questions.error.message}</p>
        <button type="button" className={lineButton} onClick={() => questions.refetch()}>
          もう一度
        </button>
      </div>
    );
  }

  const list = questions.data.questions;

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = buildDiagnosisRequest(form, list);
    if (!result.ok) {
      setProblem(result.message);
      return;
    }
    setProblem("");
    setWaiting(true);
    create.mutate(result.request);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-10">
      <h1 className="text-xl font-black tracking-wide text-balance sm:text-2xl">
        あなたのことを教えてください
      </h1>
      <label className="flex flex-col gap-3">
        <span className="font-bold">GitHub の名前</span>
        <input
          className={field}
          value={form.githubLogin}
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          placeholder="例：octocat"
          onChange={(event) => setForm({ ...form, githubLogin: event.target.value })}
        />
      </label>
      {list.map((question) => (
        <QuestionField
          key={question.id}
          question={question}
          value={form.answers[question.id] ?? ""}
          onChange={(value) =>
            setForm((prev) => ({ ...prev, answers: { ...prev.answers, [question.id]: value } }))
          }
        />
      ))}
      <label className="flex flex-col gap-3">
        <span className="font-bold">ほかに興味のあること（あれば。「、」で区切る）</span>
        <input
          className={field}
          value={form.extraInterests}
          onChange={(event) => setForm({ ...form, extraInterests: event.target.value })}
        />
      </label>
      <div className="flex flex-col items-center gap-4">
        <p className="text-xs text-white/50">質問は、答えなくても診断できます。</p>
        {problem && (
          <p role="alert" className="text-sm font-bold">
            {problem}
          </p>
        )}
        <button type="submit" className={lineButton} disabled={create.isPending}>
          診断する
        </button>
      </div>
    </form>
  );
}
