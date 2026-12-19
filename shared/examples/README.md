# shared/examples/

確かめ用の例の JSON。`shared/src/diagnosis.test.ts` と `shared/src/notebook.test.ts` が、形に合うか（合わないか）を確かめる。
中身はすべて作りものの例で、実在の人やイベントではない。

| ファイル                              | 中身                                                         | 形に合うか           |
| ------------------------------------- | ------------------------------------------------------------ | -------------------- |
| `freshman-empty.json`                 | GitHub がほぼ空の1年生（初めての診断）                       | 合う                 |
| `answers-only.json`                   | 公開の活動が 0 件で、根拠が本人の答えだけの人（Q43）         | 合う                 |
| `some-activity.json`                  | 少し活動がある人（前回との差分つき。Lv2 → Lv3）              | 合う                 |
| `broken-unknown-evidence-id.json`     | わざと壊した例。ほめる点が、実在しない根拠 ID を引用している | 合わない（弾かれる） |
| `notebook.json`                       | 話せるネタ帳（保存したほめ言葉が 3 つ）                      | 合う                 |
| `questions.json`                      | AI の短い質問の一覧（短い文と選ぶ形が 1 つずつ）             | 合う                 |
| `diagnosis-request-with-answers.json` | 答え付きの診断の入力                                         | 合う                 |
| `save-praise-request.json`            | ネタ帳に保存する入力（診断の ID とほめた点の番号）           | 合う                 |

診断の例（`freshman-empty.json`・`some-activity.json`・壊した例）のレベル・数・規則の版は、`api/src/level/level.ts` の規則で数えた値と合わせてある。`api/src/level/examples.test.ts` が、`web/src/demo/`・`web/src/mocks/` の見本といっしょに確かめる。規則を変えたら、見本も直す。
