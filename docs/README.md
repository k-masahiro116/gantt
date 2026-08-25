# 設計資料

このフォルダは、アプリの **動かし方** ではなく、**なぜこう作るか・何を出するか** を書いたものです。起動方法・データ形式・API はリポジトリ直下の [README.md](../README.md) を見てください。

見た目の確認は本番の 3 トップ（`/` / `/project/<id>` / `/effort`）で行う。

## 分類

文書は 4 つに分ける。混ぜて読まない。

| 分類 | フォルダ | 何のためか | 実装のとき |
|---|---|---|---|
| 設計思想 | [philosophy/](./philosophy/) | 何を目指し、何を固定し、何をやらないか | 新機能が北極星とスタックに合うか |
| 設計規則 | [rules/](./rules/) | クリック・色・ボタンでやってよいこと／いけないこと。仕様の書き方 | 迷ったらここ。仕様より先に守る |
| 設計仕様 | [specs/](./specs/) | 画面・機能の出すもの・出さないもの・操作・受け入れ条件 | その画面を直す／足すとき。枠は `chrome.md` |
| 開発の経緯 | [history/](./history/) | 当時の不足と引っかかり。着手の理由の記録 | なぜその波になったかを確認する |

波（Wave 0〜6）の記録は思想の [作戦](./philosophy/strategy.md) にある。課題の元リストは経緯の [改善点](./history/improvements.md) である。

## ファイル

### 設計思想

| ファイル | 目的 |
|---|---|
| [strategy.md](./philosophy/strategy.md) | スタック固定、北極星、「やらないこと」、Wave 0〜6 |

### 設計規則

| ファイル | 目的 |
|---|---|
| [ux-review.md](./rules/ux-review.md) | シングルクリック、今日＝赤／遅延＝アンバー、主 CTA は 1 つ、など |
| [spec-template.md](./rules/spec-template.md) | 新しい仕様を `specs/` に足すときの骨組み |

### 設計仕様

| ファイル | 目的 |
|---|---|
| [chrome.md](./specs/chrome.md) | 3 トップの共通枠（余白・ヘッダー・状態・要約・ツールバー） |
| [dashboard.md](./specs/dashboard.md) | ダッシュボード。今日どれを開くか。枠は `chrome.md` |
| [timeline.md](./specs/timeline.md) | プロジェクト管理右の時系列。第 4 の排他画面にしない |
| [effort.md](./specs/effort.md) | 工数管理。暦月の計画と実績。枠は `chrome.md` |
| [effort-assign.md](./specs/effort-assign.md) | 月次計画の割り当てダイアログ。見る／作るを同時に出さない |

### 開発の経緯

| ファイル | 目的 |
|---|---|
| [improvements.md](./history/improvements.md) | 現行実装を触って見つけた改善点の棚卸し（P1〜P3） |

## 読む順

1. **何を目指すか** → [作戦](./philosophy/strategy.md)
2. **やってよいか** → [UI/UX 精査](./rules/ux-review.md)
3. **なぜ着手したか** → [改善点](./history/improvements.md)
4. **3 トップの枠** → [共通ベース](./specs/chrome.md)
5. **その画面の中身** → [ダッシュボード](./specs/dashboard.md) / [タイムライン](./specs/timeline.md) / [工数](./specs/effort.md) / [割り当て](./specs/effort-assign.md)

新しい画面やペインを足すときは、作戦の波に載せたうえで [spec-template.md](./rules/spec-template.md) を `docs/specs/` にコピーする。ダッシュボード・プロジェクト管理・工数管理と同じ階層なら、先に [chrome.md](./specs/chrome.md) の枠に載せる。ヘッダーを画面設計で再定義しない。埋まるまで実装に入らない。

## このフォルダにまだ無いもの

カレンダー、休暇・休日の背景、タスク詳細バブルなどは、専用の設計書を書かずに実装に入りました。後から仕様を固めるときは、上の型に合わせて `specs/` に足します。
