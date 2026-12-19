import {
  ANSWER_TEXT_MAX_LENGTH,
  GITHUB_LOGIN_MAX_LENGTH,
  type Question,
} from "@next-commit/shared";
import { type FormEvent, useEffect, useState } from "react";
import { useCreateDiagnosis, useQuestions } from "@/api";
import { apiMode, currentSearch } from "@/api/mode";
import { tokenStore } from "@/auth";
import { loginFromAccessToken } from "@/auth/loginName";
import { lineButton } from "@/components/DarkLayout";
import { RecoverAction } from "@/components/RecoverAction";
import { WaitingScreen } from "@/components/WaitingScreen";
import { dropCurtain } from "@/lib/curtain";
import {
  buildDiagnosisRequest,
  EXTRA_INTERESTS_MAX_LENGTH,
  findMissing,
  GITHUB_LOGIN_FIELD,
  type QuestionForm,
} from "@/lib/diagnosisRequest";
import { loadDraft, saveDraft } from "@/lib/questionDraft";

const field =
  "min-h-11 w-full rounded-sm border border-white/30 bg-black/40 px-3 py-2 text-base text-white placeholder:text-white/30 focus:border-white focus:outline-none";

const lightButton =
  "inline-flex min-h-11 items-center justify-center rounded-sm border border-foreground/60 px-5 text-sm font-bold transition-colors hover:bg-foreground/5";

/** 足りない欄の文の色。お祝いの赤とは分ける。 */
const warning = "text-sm font-bold text-amber-300";

const fieldId = (key: string) => `field-${key}`;
const warningId = (key: string) => `warning-${key}`;

/** 見出しの横に小さく付ける「必須」「任意」。 */
function Tag({ required }: { required: boolean }) {
  return (
    <span
      className={`ml-2 inline-block rounded-sm border px-1.5 align-middle text-xs leading-5 font-bold ${
        required ? "border-white/70 text-white" : "border-white/20 text-white/50"
      }`}
    >
      {required ? "必須" : "任意"}
    </span>
  );
}

/** 足りない欄まで動かし、そこから入力を始められるようにする。 */
function moveTo(key: string) {
  const element = document.getElementById(fieldId(key));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  element?.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
}

function showDiagnosis() {
  dropCurtain();
  window.location.hash = "#/diagnosis";
}

/** 問い 1 つ。選ぶ問いは必須（もう一度押すと外れる）。文の問いは飛ばせる。 */
function QuestionField({
  question,
  value,
  missing,
  onChange,
}: {
  question: Question;
  value: string;
  missing: boolean;
  onChange: (value: string) => void;
}) {
  if (question.answerType === "text") {
    return (
      <label className="flex flex-col gap-3">
        <span className="phrase font-bold">
          {question.text}
          <Tag required={false} />
        </span>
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
    <fieldset
      id={fieldId(question.id)}
      className="flex flex-col gap-3"
      aria-describedby={missing ? warningId(question.id) : undefined}
    >
      <legend className="phrase mb-3 font-bold">
        {question.text}
        <Tag required />
      </legend>
      <div className="flex flex-wrap gap-2">
        {question.choices.map((choice) => (
          <button
            key={choice}
            type="button"
            aria-pressed={value === choice}
            onClick={() => onChange(value === choice ? "" : choice)}
            className="min-h-11 min-w-11 rounded-sm border border-white/40 px-3 text-sm transition-colors hover:border-white aria-pressed:border-white aria-pressed:bg-white aria-pressed:text-black"
          >
            {choice}
          </button>
        ))}
      </div>
      {missing && (
        <p id={warningId(question.id)} className={warning}>
          選んでください
        </p>
      )}
    </fieldset>
  );
}

/** ログインした人の GitHub の名前（本物のモードだけ）。無ければ空。名前の欄に最初から入れておく。 */
function signedInLogin(): string {
  if (apiMode !== "api") return "";
  const token = tokenStore.get();
  return token ? (loginFromAccessToken(token) ?? "") : "";
}

/**
 * 質問に答える画面。「診断する」を押すと、同じ画面の中で待ち時間に変わる
 * （入力はこの部品が持ち続けるので、失敗して戻っても消えない）。
 */
export function QuestionsPage() {
  const questions = useQuestions();
  const create = useCreateDiagnosis();
  // 結果の画面から戻ってきたときは、前に入れた内容を初めの値にする（メモリだけ。直して送り直せる）。
  const [form, setForm] = useState<QuestionForm>(
    () =>
      loadDraft(currentSearch()) ?? {
        githubLogin: signedInLogin(),
        extraInterests: "",
        answers: {},
      },
  );
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState("");
  // 一度「診断する」を押すまでは、足りない欄の文を出さない。
  const [tried, setTried] = useState(false);

  // 入力のたびに覚える（送る前に離れても、最後の入力が残る）。
  useEffect(() => {
    saveDraft(form, currentSearch());
  }, [form]);

  // 結果の画面の下から戻ってきても、先頭から出す。
  // scrollTo は値を返すブラウザがあるので、後片付けと取り違えないように波かっこで包む。
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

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
            <RecoverAction
              error={create.error}
              onRetry={() => create.variables && create.mutate(create.variables)}
              className={lightButton}
              onQuestionsPage
            />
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
  const missing = tried ? findMissing(form, list) : [];
  const nameMissing = missing.includes(GITHUB_LOGIN_FIELD);

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    const result = buildDiagnosisRequest(form, list);
    if (!result.ok) {
      const [first] = result.missing;
      // 足りない欄があるときは、欄の近くに文が出るので、下の文は出さない。
      setProblem(first ? "" : result.message);
      if (first) moveTo(first);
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
      <label id={fieldId(GITHUB_LOGIN_FIELD)} className="flex flex-col gap-3">
        <span className="phrase font-bold">
          GitHub の名前
          <Tag required />
        </span>
        <input
          className={field}
          required
          aria-invalid={nameMissing}
          aria-describedby={nameMissing ? warningId(GITHUB_LOGIN_FIELD) : undefined}
          value={form.githubLogin}
          maxLength={GITHUB_LOGIN_MAX_LENGTH}
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          placeholder="例：octocat"
          onChange={(event) => setForm({ ...form, githubLogin: event.target.value })}
        />
        {nameMissing && (
          <span id={warningId(GITHUB_LOGIN_FIELD)} className={warning}>
            入力してください
          </span>
        )}
      </label>
      {list.map((question) => (
        <QuestionField
          key={question.id}
          question={question}
          value={form.answers[question.id] ?? ""}
          missing={missing.includes(question.id)}
          onChange={(value) =>
            setForm((prev) => ({ ...prev, answers: { ...prev.answers, [question.id]: value } }))
          }
        />
      ))}
      <label className="flex flex-col gap-3">
        <span className="phrase font-bold">
          ほかに興味のあること（「、」で区切る）
          <Tag required={false} />
        </span>
        <input
          className={field}
          value={form.extraInterests}
          maxLength={EXTRA_INTERESTS_MAX_LENGTH}
          onChange={(event) => setForm({ ...form, extraInterests: event.target.value })}
        />
      </label>
      <div className="flex flex-col items-center gap-4">
        <p className="text-xs text-white/50">文で答える問いは、飛ばしても大丈夫です。</p>
        {problem && (
          <p role="alert" className={warning}>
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
