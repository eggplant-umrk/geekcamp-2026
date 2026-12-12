# japanese-guard

Claude Code の返事が英語主体になったとき、止めて日本語で書き直させる Stop hook。

- 出どころ：https://github.com/minorun365/claude-code-japanese-guard （Apache-2.0。LICENSE と NOTICE を同じフォルダに置いてある）
- 2026/12/12 に、梅澤の頼みで入れた。中身は相談役が全行を読んで、外への通信・ファイルの書き込み・秘密の値に触れる処理が無いことを確かめた
- 設定は `.claude/settings.json`（このリポジトリで開いた Claude Code のセッションすべてに効く。新しく開いたセッションから有効）
- 必要なもの：Python 3。Windows で `python3` が無いときは `python` で動かす
- 無効にしたいとき：環境変数 `JAPANESE_GUARD_DISABLE=1`
