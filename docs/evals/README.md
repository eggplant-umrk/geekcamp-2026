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

### Windows（PowerShell）での流し方

`pnpm evals` の中身（`RUN_EVALS=1 vitest …`）は bash の書き方なので、Windows ではそのままでは動かない（pnpm は Windows では、スクリプトを cmd で動かすため）。PowerShell では、環境変数を先に入れてから、評価のファイルを直接流す。リポジトリの一番上のフォルダーで、次を上から順に打つ。

```powershell
# 1. api/.dev.vars から、評価に要る ANTHROPIC_API_KEY だけを、この窓の中だけの環境変数にする（値は画面に出さない）
Get-Content api/.dev.vars | ForEach-Object {
  if ($_ -match '^\s*ANTHROPIC_API_KEY\s*=\s*(.*?)\s*$') {
    Set-Item -Path Env:ANTHROPIC_API_KEY -Value $Matches[1]
  }
}

# 2. 評価を流す合図を入れる
$env:RUN_EVALS = "1"

# 3. 評価のファイルだけを流す（pnpm evals と同じ中身）
pnpm exec vitest run api/src/evals/run.eval.test.ts

# 4. 終わったら、合図とキーを消す（窓を閉じても消える）
Remove-Item Env:RUN_EVALS, Env:ANTHROPIC_API_KEY -ErrorAction SilentlyContinue
```

- 1 は、ほかのキー（GITHUB_TOKEN・DATABASE_URL など）を読み込まない。評価に要らないものを窓に残さないため。値の前後の空白は取り除く。値の前後に `"` を付けている行は、`"` ごと入ってしまうので、`api/.dev.vars` には `"` を付けずに書く
- 値を `$env:ANTHROPIC_API_KEY` などで画面に出さない。`Get-ChildItem Env:` も、キーが表示されるので打たない
- 入れたかを確かめたいときは、値ではなく、あるかどうかだけを見る：`[bool]$env:ANTHROPIC_API_KEY`（`True` なら入っている）
- 4 で、入れたものを全部消す。環境変数は、その PowerShell の窓の中だけで効く。ほかの窓や、次に開いた窓には残らない
- ほかの bash の書き方（`set -a; . api/.dev.vars; set +a`）は、Git Bash や WSL ならそのまま使える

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
