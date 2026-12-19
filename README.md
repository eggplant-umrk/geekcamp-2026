# geekcamp-2026（技育CAMPハッカソン 2026年度 Vol.7）

技育CAMPハッカソン 2026年度 Vol.7 用のリポジトリです。

## チーム

| 名前 | 担当 |
|---|---|
| 梅澤 | バックエンド・AI・デプロイ |
| あいら | フロントエンド・デバッグ |

## フォルダの使い方

| フォルダ | 入れるもの |
|---|---|
| `docs/` | 決めたこと・メモ |
| `docs/idea.md` | アイデアの案と、選んだ理由 |
| `docs/interview/` | 使う人への聞き取りのメモ |
| `docs/pitch/` | 発表の台本・スライドの下書き・想定質問 |
| `docs/GitHub運用ルール.md` | GitHub の使い方の決まり（**最初に読んでください**） |
| `docs/project-facts.md` | 表記・場所・日程などの事実 |
| `docs/numbers.md` | 数字（費用・時間）。数字はここにだけ書く |
| `docs/questions-for-user.md` | 迷ったことを、選ぶ形で書く場所 |
| `CLAUDE.md` | AI のセッション共通の決まり |
| `shared/` | データの形（Zod）と、確かめ用の例の JSON。**正はここ** |
| `api/` | Hono API（梅澤） |
| `web/` | 画面（あいら。React + Vite + TypeScript、Cloudflare Pages） |
| `hardware/` | 電子工作・回路・3D データなど |
| `assets/` | 画像・ロゴ・動画の素材 |

## 大事な日

| 日時 | 何があるか |
|---|---|
| 2026/11/30（月）19:00 | キックオフ（開発開始） |
| 1週目のうち | 役割の決定、チーム名・作品名を名簿に記入 |
| 2週目〜前日 | 発表の投影練習（必ず1回） |
| **2026/12/19（土）21:00** | **コードフリーズ**（発表用の安定版デモの完成目標） |
| **2026/12/20（日）10:00** | **スライドの共有URLを名簿に記入**（以後の編集は禁止） |
| 2026/12/20（日） | 成果発表（第 1 部と第 2 部。どちらかは選べない。発表順は1週間前に公開）。ノビシロは第 1 部。時刻と持ち時間は `docs/numbers.md` の「発表」 |

## 動かし方

ノビシロは、GitHub の活動から、ほめる点と次にやることを見つけるアプリです。画面は 5 つ（はじめ・質問・待ち時間・診断の結果・話せるネタ帳。`docs/screens.md`）、API は `api/` にあります（道は `docs/api.md`）。本番の URL は `docs/project-facts.md` の「場所」の表にあります。

Node.js 24 以上と pnpm が要ります。

```bash
pnpm install
pnpm dev         # 画面を手元で動かす（見本のデータが出る）
pnpm typecheck   # 型の確認
pnpm lint        # 静的解析（Biome）
pnpm test        # テスト（Vitest）
pnpm --filter web build   # web の build（出力は web/dist）
```

手元の動かし方のくわしい話は `web/README.md`、本物の api/ につなぐ手順は `docs/deploy-steps.md` にあります。
