import type { QuestionForm } from "./diagnosisRequest";

// 質問の画面で入れた内容を、同じタブの中だけで覚えておく入れ物。
// 覚える場所はこのモジュールの変数（メモリ）だけ。localStorage・sessionStorage・URL には入れない。
// 答えは本人の情報なので、ページを読み込み直したら（メモリごと）消える。

interface Draft {
  form: QuestionForm;
  /** 覚えたときの URL の ?～。見本の ?demo= や &step= が変わったら捨てるために持つ。 */
  search: string;
}

let draft: Draft | null = null;

/** 入れ物の中に写して渡す（外から書き換えられないように）。 */
const copy = (form: QuestionForm): QuestionForm => ({ ...form, answers: { ...form.answers } });

/** 今の入力を覚える。search は今の URL の ?～。 */
export function saveDraft(form: QuestionForm, search: string): void {
  draft = { form: copy(form), search };
}

/** 覚えた入力を返す。無い・覚えたときの ?～ と違うときは null（違うときは捨てる）。 */
export function loadDraft(search: string): QuestionForm | null {
  if (!draft) return null;
  if (draft.search !== search) {
    draft = null;
    return null;
  }
  return copy(draft.form);
}

/** 覚えた入力を消す（ログアウト・ログインが終わったとき）。 */
export function clearDraft(): void {
  draft = null;
}
