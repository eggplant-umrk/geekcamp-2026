# AI の評価（Evals）

AI のほめ文が、毎回、決まりを守っているかを、本物の Claude で確かめる準備。
「たまたま 1 回通った」を見逃さないように、同じ問題を何回も流す。

## 何を確かめるか

見本の 2 人（`freshman`・`sophomore`。見本の GitHub login は `api/src/fixtures/`）それぞれについて、次の 4 つを確かめる。

| 名前 | 確かめること |
| --- | --- |
| `citedIdsExist` | 引用した根拠 ID（`ev_...`）がすべて、AI に渡した根拠に実在する（おすすめイベントの ID も、候補に実在する） |
| `hasPraise` | ほめる点が 1 つ以上ある（それぞれに根拠 ID が 1 つ以上） |
| `nextActionsCount` | 次にやることが 1〜3 個 |
| `japaneseOnly` | 出力が日本語だけ |

### 「日本語だけ」の決め方

出力の文（ほめる点・足りないところ・次にやること・おすすめの理由）を 1 つずつ見る。

1. 次のものは消してから数える（英字があってよいもの）
   - 根拠 ID（`ev_...`）とイベント ID（`evt_...`）
   - URL
   - バッククォートで囲んだコードの名前（`` `useEffect` `` など）
   - AI に渡した入力にある固有名詞（根拠の題名・リポジトリ名・言語・イベント名・タグ）と、決まった言葉（GitHub・Zenn・Qiita・connpass・README・Git・Claude）
2. 残りの文字を数える。日本語（ひらがな・カタカナ・漢字）が 1 文字以上あり、英字の割合（英字 ÷（英字 ＋ 日本語））が 30% 以下なら合格。
3. 文が 1 つでも不合格なら、`japaneseOnly` は落ちる。

決まりの値は `api/src/evals/checks.ts`（`MAX_LATIN_RATIO`・`ALLOWED_LATIN_WORDS`）にある。

## 作りの置き場所

- `api/src/evals/cases.ts`：問い（見本の 2 人）。入力は、診断の流れ（`diagnosis/runner.ts`）と同じ関数（根拠を作る・レベル・差分・イベントを絞る）で作る
- `api/src/evals/checks.ts`：上の 4 つを判定する純粋な関数。落ちたものの名前と理由を返す
- `api/src/evals/checks.test.ts`：確かめの関数のテスト（偽の出力。Claude は呼ばない）
- `api/src/evals/run.eval.test.ts`：本物の Claude で、同じ問題を 5 回ずつ流して、表で出す

## どう流すか

本物の Claude を呼ぶのは、環境変数 `RUN_EVALS=1` と `ANTHROPIC_API_KEY` の**両方**があるときだけ。無いときは skip して、理由を 1 行出す。`pnpm test`（CI を含む）では、本物の Claude は呼ばれない。

手元（bash）での流し方。キーは `api/.dev.vars` から読み込むので、値は打たない・表示しない。

```bash
set -a; . api/.dev.vars; set +a
pnpm evals
```

- `pnpm evals` は、`RUN_EVALS=1` を付けて、評価のファイルだけを流す
- 流す前に、`ANTHROPIC_API_KEY` の値を `echo` などで表示しない
- 回数の上限は、評価のために、メモリの limiter を「1 人あたり 10 回（5 回 × 作り直し 1 回）」にしている（本番の上限とは別）

## 結果の見方

次のような表が出る。

| 問い | 回 | 結果 | 落ちた確かめ | 備考 |
| --- | --- | --- | --- | --- |
| freshman | 1 | 通った | - | |
| sophomore | 3 | 落ちた | japaneseOnly | 日本語でない文: praises[0].text |

- 問いごとに「何回中何回通ったか」と、確かめごとの落ちた数が最後に出る
- 全部の回が通れば成功。1 回でも落ちたらテストが失敗する
- 備考の「作り直し 2 回」は、1 回目が書き手の確かめ（形・ID の実在）を通らず、作り直して通ったという意味
- 落ちた確かめの名前は `writer` のときがある。これは、書き手が 2 回とも確かめを通せず、答えを返せなかったもの。理由は備考に出る
- 落ちたら、プロンプト（`api/src/ai/prompt.ts`）を直して、もう一度流す

## お金がかかること

流すと、Claude を 2 人 × 5 回 ＝ 10 回以上呼ぶ（作り直しがあると増える）。値段・上限の数字は `docs/numbers.md` を見る（ここには書かない）。梅澤に聞いてから流す（CLAUDE.md の 4）。
