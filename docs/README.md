# 設計資料

このフォルダは、アプリの **動かし方** ではなく、**なぜこう作るか・何を出するか** を書いたものです。起動方法・データ形式・API はリポジトリ直下の [README.md](../README.md) を見てください。

見た目の確認は、ログイン後の 3 トップ（`/` / `/project/<id>` / `/effort`）、一覧（`/projects`）、門（`/login` / `/setup`）で行う。

## 分類

文書は 4 つに分ける。混ぜて読まない。

| 分類 | フォルダ | 何のためか | 実装のとき |
|---|---|---|---|
| 設計思想 | [philosophy/](./philosophy/) | 何の道具か、何を固定し、何をやらないか、次に何を足してよいか | 新機能が北極星と役割分担に合うか |
| 設計規則 | [rules/](./rules/) | クリック・色・ボタンでやってよいこと／いけないこと。仕様の書き方 | 迷ったらここ。仕様より先に守る |
| 設計仕様 | [specs/](./specs/) | 画面・機能の出すもの・出さないもの・操作・受け入れ条件 | その画面を直す／足すとき。作業の枠は `chrome.md`。門は `login.md` |
| 開発の経緯 | [history/](./history/) | 当時の不足と引っかかり。着手の理由の記録 | なぜその波になったかを確認する |

いまの北極星と次の波は思想の [設計思想](./philosophy/strategy.md) にある。終わった波は経緯の [波の記録](./history/waves.md)。当時の課題リストは [改善点](./history/improvements.md) である。

## ファイル

### 設計思想

| ファイル | 目的 |
|---|---|
| [strategy.md](./philosophy/strategy.md) | 何の道具か、北極星、固定、やらないこと、次の波 |

### 設計規則

| ファイル | 目的 |
|---|---|
| [ux-review.md](./rules/ux-review.md) | シングルクリック、今日＝赤／遅延＝アンバー、主 CTA は 1 つ、など |
| [spec-template.md](./rules/spec-template.md) | 新しい仕様を `specs/` に足すときの骨組み |

### 設計仕様

| ファイル | 目的 |
|---|---|
| [chrome.md](./specs/chrome.md) | 作業画面の共通枠（余白・ヘッダーの 3 トップ切替・状態・要約・ツールバー）。アカウントは枠の右 |
| [dashboard.md](./specs/dashboard.md) | ダッシュボード。今日どれを開くか。枠は `chrome.md` |
| [timeline.md](./specs/timeline.md) | プロジェクト管理右の時系列。第 4 の排他画面にしない |
| [project-effort.md](./specs/project-effort.md) | プロジェクト管理右の人別割当。Wave 9。第 4 タブにしない |
| [effort.md](./specs/effort.md) | 工数管理。暦月。画面はその人の 1 枚。記録は自分。案件計画は [project-hours.md](./specs/project-hours.md) |
| [project-hours.md](./specs/project-hours.md) | 案件の工数。人別割当を年と月の表にした本体。`GET /project/<id>/effort` |
| [effort-assign.md](./specs/effort-assign.md) | 月次計画の割り当てダイアログ。見る／作るを同時に出さない |
| [effort-routine.md](./specs/effort-routine.md) | 定型の名前。工数の表でクリックして直す。実装済み |
| [login.md](./specs/login.md) | 門。初期設定・ログイン・ログアウト・セッション（Wave 7） |
| [users.md](./specs/users.md) | ユーザー管理のユーザー一覧。権限は保留。作業のトップではない（Wave 7） |
| [user-assign.md](./specs/user-assign.md) | プロジェクト割当。人 × 案件 × 月の所属。鍵ではない。`/users/assignments` |
| [data.md](./specs/data.md) | データ契約。`version`、日付の往復、Frappe 同梱。`2` はアカウント。任意の `assignee` / `color` は `task-meta.md` |
| [task-meta.md](./specs/task-meta.md) | 工程の色・担当・複製・CSV（Wave 5）。新しいトップは作らない |
| [gutter.md](./specs/gutter.md) | ガント左の `+` メニュー。空行 / タスク（Wave 3）。新しいトップは作らない |
| [project-close.md](./specs/project-close.md) | 案件の完了。一覧は `GET /projects`。版は上げない |

### 開発の経緯

| ファイル | 目的 |
|---|---|
| [waves.md](./history/waves.md) | 終わった波と番号なしの更新。番号付きの次は無い |
| [improvements.md](./history/improvements.md) | 2026-08-22 の課題棚卸し（P1〜P3）。進捗管理には使わない |

## 読む順

1. **何を目指すか** → [設計思想](./philosophy/strategy.md)
2. **やってよいか** → [UI/UX 精査](./rules/ux-review.md)
3. **なぜそうなったか** → [波の記録](./history/waves.md) / [改善点](./history/improvements.md)
4. **作業の枠** → [共通ベース](./specs/chrome.md)
5. **その画面の中身** → [ダッシュボード](./specs/dashboard.md) / [タイムライン](./specs/timeline.md) / [工数](./specs/effort.md) / [案件の工数](./specs/project-hours.md) / [割り当て](./specs/effort-assign.md) / [定型](./specs/effort-routine.md) / [人別割当](./specs/project-effort.md) / [工程の色・担当](./specs/task-meta.md) / [ガター](./specs/gutter.md) / [案件の完了](./specs/project-close.md)
6. **門とアカウント（Wave 7）** → [ログイン](./specs/login.md) / [ユーザー](./specs/users.md) / [プロジェクト割当](./specs/user-assign.md)
7. **データの土台** → [データ契約](./specs/data.md)

新しい画面やペインを足すときは、思想の次の波に載せたうえで [spec-template.md](./rules/spec-template.md) を `docs/specs/` にコピーする。ダッシュボード・プロジェクト管理・工数管理と同じ階層なら、先に [chrome.md](./specs/chrome.md) の枠に載せる。門は枠を使わない。ヘッダーを画面設計で再定義しない。埋まるまで実装に入らない。

## このフォルダにまだ無いもの

カレンダー、休暇・休日の背景、タスク詳細バブルなどは、専用の設計書を書かずに実装に入りました。後から仕様を固めるときは、上の型に合わせて `specs/` に足します。
