# 決めたこと

決めたことと、その理由を残す。新しいものを上に足す。

## 2026/12/12　api/ に入れるパッケージの版（A5 の夜、リーダーが決めた）

- 決めたこと：`@anthropic-ai/sdk` は 1.19.0（1.20.0 は公開から 2 日以内だったため 1 つ前）。`postgres` は 3.4.11（4.3.0 は出たばかりの大きな版上げで、Drizzle が合うか分からないため）。`msw` は web/ と同じ 3.0.8
- 決めたこと：drizzle-kit が連れてくる esbuild の install スクリプトは動かさない（`allowBuilds: esbuild: false`）。理由：スクリプトを止めたままだと `pnpm install` が失敗して CI が落ちる。動かさない方が外に触れず、戻しやすい。drizzle-kit はこのままで動いた

## 2026/12/6　改行は LF にそろえる

- 決めたこと：改行は LF にそろえる。`.gitattributes` に `* text=auto eol=lf` を書いた
- 理由：Windows の手元で Biome が失敗したため（git が CRLF で取り出していた）

## 2026/12/6　stack-diagram の使い方

- 決めたこと：12/4 に一時フォルダへ取得した stack-diagram は、構成図の作り直しに使ってよい
- 新しく取ってくる・入れるのは、今までどおり先に梅澤に聞く

## 2026/12/5　作品名を「ノビシロ」に変えた

- 決めたこと：作品名を「ノビシロ」にする。英字は nobishiro（すべて小文字）
- 前の名前：ネクストコミット（仮の名前。今後は使わない）
- 理由：同名のサービス「NextCommit」があり、就活・エンジニア向けで分野が近いため
- 変えないもの：リポジトリ名 geekcamp-2026、`package.json` の name（import が壊れるため）
- 記録として前の名前を残す場所：`docs/ideas-pool.md`、`docs/from_consult/` の過去の文書、`docs/idea.md` の見出しの注記
- 正式な表記の置き場：`docs/project-facts.md`
