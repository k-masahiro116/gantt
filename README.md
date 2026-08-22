# 日程管理ガントチャート

Python で動く日程管理 Web アプリです。タスクの開始日・終了日を [Frappe Gantt](https://github.com/frappe/gantt) のガントチャートで表示します。

フロントの描画は [コピペ de UI のガントチャートサンプル](https://copipe-de-ui.net/examples/chart-gantt-1) をベースにします。サンプルは静的 JSON の表示デモなので、本アプリでは Python 側でデータを持ち、閲覧・追加・更新できるようにします。

## 参考実装

- サンプル: https://copipe-de-ui.net/examples/chart-gantt-1
- カレンダー: https://copipe-de-ui.net/examples/date-calendar-1
- タイムライン: https://copipe-de-ui.net/examples/data-timeline-1
- ライブラリ: [Frappe Gantt v1.2.2](https://www.npmjs.com/package/frappe-gantt)
  - CSS: `https://cdn.jsdelivr.net/npm/frappe-gantt@1.2.2/dist/frappe-gantt.css`
  - JS: `https://cdn.jsdelivr.net/npm/frappe-gantt@1.2.2/dist/frappe-gantt.umd.js`

サンプルが提供しているもの:

- JSON の `tasks` 配列を `new Gantt()` に渡して描画
- Day / Week / Month の表示切替（`change_view_mode()`）
- タスクバーのドラッグ・リサイズ
- 読み込み中・失敗時のメッセージ

サンプルが扱わないもの（本アプリで Python 側に載せる）:

- 日程変更の保存
- タスクの追加・編集・削除
- 進捗率（`progress`）と依存関係（`dependencies`）の表示・編集・保存

## ゴール

ブラウザで工程表を開き、タスクの期間・進捗・依存関係を一覧できること。ドラッグで日付や進捗を動かしたらサーバーに保存し、再読み込みしても同じ状態が見えること。

## 想定構成

```
ブラウザ
  └── Frappe Gantt（表示・ドラッグ）
        └── Python Web アプリ（タスクの CRUD・JSON API）
              └── 保存先（まずは JSON ファイル。必要なら後から DB）
```

- **フロント**: HTML / CSS / バニラ JavaScript + Frappe Gantt（CDN）
- **バックエンド**: Python（Flask を想定。実装時に確定）
- **データ**: プロジェクトごとに `id` / `name` / `start` / `end` / `progress` / `dependencies` を持つ JSON を API で返す
- **Frappe 設定**: サンプルは `readonly_progress: true`。本アプリでは `false` にして進捗も編集する

`fetch` は `file://` では動かないため、Python の開発サーバー経由（`http://`）で開きます。

## データの形

プロジェクトごとにタスクを持ちます。日付は `YYYY-MM-DD`、依存関係は**同じプロジェクト内**の先行タスク ID をカンマ区切りにします。進捗と依存関係は初期から必須フィールドとして扱います（依存がない場合は空文字）。

```json
{
  "projects": [
    {
      "id": "site-launch",
      "name": "サイト公開プロジェクト",
      "tasks": [
        {
          "id": "requirements",
          "name": "要件整理",
          "start": "2026-08-03",
          "end": "2026-08-07",
          "progress": 100,
          "dependencies": ""
        },
        {
          "id": "design",
          "name": "画面設計",
          "start": "2026-08-10",
          "end": "2026-08-19",
          "progress": 40,
          "dependencies": "requirements"
        }
      ]
    }
  ]
}
```

既存の `{ "tasks": [...] }` 形式のファイルは、起動後の保存時に「サイト公開プロジェクト」へ自動で移します。

| フィールド | 必須 | 説明 |
|---|---|---|
| `projects[].id` | はい | プロジェクトの一意な ID |
| `projects[].name` | はい | プロジェクト名 |
| `projects[].days_off` | いいえ | 休暇・休日。タスクではない。ガントでは背景の縦帯 |
| `id` | はい | タスクの一意な ID（全プロジェクトで一意） |
| `name` | はい | 表示名 |
| `start` | はい | 開始日 |
| `end` | はい | 終了日 |
| `progress` | はい | 進捗（0–100）。未着手は `0` |
| `dependencies` | はい | 先行タスクの ID。複数は `"design,content"` のようにカンマ区切り。なしは `""` |
| `row_type` | はい | `task`（通常）または `spacer`（空行）。空行は `name` 不要 |

休暇・休日（`days_off`）:

| フィールド | 必須 | 説明 |
|---|---|---|
| `id` | はい | 一意な ID |
| `kind` | はい | `leave`（休暇）または `holiday`（休日） |
| `name` | はい | 表示名 |
| `start` | はい | 開始日 |
| `end` | はい | 終了日 |

## 画面

1. **ダッシュボード**（`/`）: 今日の日付、遅延・今日の件数、今日やること、プロジェクトカード
2. **ガント**（`/project/<id>`）: パンくず「日程管理 / 案件名」、チャート、日 / 週 / 月、「今日へ」、タスク追加
3. **カレンダー**（`/project/<id>/calendar`）: 同じ案件画面の月カレンダー
4. **タスク**（`/project/<id>/tasks`）: タスク一覧。編集・削除・上下の並び替え
5. ツールバーの「ガント | カレンダー | タスク」で切り替える。3画面は同時に出さない
6. 案件画面の右上「タイムライン」で、開始日順の時系列を右列に表示 / 非表示できる（担当者は出さない）
7. プロジェクトの改名・削除は案件画面の「…」メニュー
8. バーをクリックして詳細、詳細の Edit で編集。ドラッグで日程変更。カレンダーでは日付を押して予定を確認し、休暇・休日を追加できる。休暇・休日はタスクにせず、ガントでは土日と同じ縦の背景色で表示する。タスクを押すと詳細
9. ガント左の **+** で空行を追加（空行クリックでタスク追加、× で削除）
10. 削除後は「元に戻す」で取り消し可能
11. 読み込み中・保存中・失敗時のステータス表示

小画面ではガントを横スクロールできます。デスクトップでの利用を想定しています。

## API

| メソッド | パス | 内容 |
|---|---|---|
| `GET` | `/api/dashboard` | ダッシュボード用。各プロジェクトとタスク配列 |
| `GET` | `/api/projects` | プロジェクト一覧（`{ "projects": [{ "id", "name", "task_count" }] }`） |
| `POST` | `/api/projects` | プロジェクトの追加（`name`） |
| `PATCH` | `/api/projects/<id>` | プロジェクト名の変更 |
| `DELETE` | `/api/projects/<id>` | プロジェクト削除（配下のタスクも削除） |
| `GET` | `/api/tasks?project_id=` | 指定プロジェクトのタスク一覧と `days_off` |
| `POST` | `/api/tasks` | タスクまたは空行の追加。`project_id` と、任意で `index` を指定 |
| `PATCH` | `/api/tasks/<id>` | 日程・名前・進捗・依存関係・並び順（`index`）の更新 |
| `DELETE` | `/api/tasks/<id>` | タスク削除 |
| `POST` | `/api/days-off` | 休暇・休日の追加（`project_id`, `kind`, `name`, `start`, `end`） |
| `PATCH` | `/api/days-off/<id>` | 休暇・休日の更新 |
| `DELETE` | `/api/days-off/<id>` | 休暇・休日の削除 |

画面は `GET /` がダッシュボード、`GET /project/<id>` がガント、`GET /project/<id>/calendar` がカレンダー、`GET /project/<id>/tasks` がタスク一覧です。いずれも同じ HTML を返します。

## 設計資料

起動方法・データ・API はこの README。画面の役割や改善の順番は [docs/README.md](docs/README.md) に分けてあります。

| 種類 | ファイル | 目的 |
|---|---|---|
| 課題 | [docs/improvements.md](docs/improvements.md) | 不足と引っかかりの棚卸し |
| 規則 | [docs/ux-review.md](docs/ux-review.md) | クリック・色・ボタンでやってよいこと |
| 方針 | [docs/strategy.md](docs/strategy.md) | Wave 0〜5 とやらないこと |
| 画面設計 | [docs/dashboard.md](docs/dashboard.md) | `/` の玄関（今日どれを開くか） |
| 画面設計 | [docs/timeline.md](docs/timeline.md) | 案件右の時系列ペイン |
| モック | `docs/*-mock.html` | 見た目確認。仕様の正は隣の `.md` |

## ディレクトリ

```
gantt/
├── README.md              # 動かし方・データ・API
├── app.py                 # Python エントリ
├── requirements.txt
├── docs/
│   ├── README.md          # 設計資料の役割と読む順
│   ├── improvements.md    # 改善点の棚卸し
│   ├── ux-review.md       # UI 規則（採用 / 捨てる）
│   ├── strategy.md        # 改善の波
│   ├── dashboard.md       # ダッシュボード画面設計
│   ├── dashboard-mock.html
│   ├── timeline.md        # サイドタイムライン設計
│   └── timeline-mock.html
├── data/
│   ├── tasks.example.json # 初回用のサンプル
│   ├── tasks.json         # 保存データ（Git 管理外。起動後に更新される）
│   └── backups/           # 保存直前の世代バックアップ（Git 管理外）
└── static/
    ├── html/              # 画面・ダイアログ（Flask が index.html に組み合わせる）
    │   ├── index.html
    │   ├── dashboard.html
    │   ├── workspace.html
    │   ├── gantt.html
    │   ├── calendar.html
    │   ├── tasks.html
    │   └── timeline.html
    ├── css/               # base / dashboard / gantt / calendar / tasks / timeline / modal
    └── js/                # 機能ごとのスクリプト。起動は app.js
```

## 起動方法

Python 3.10 以降を想定しています。

```bash
cd gantt
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python app.py
```

ブラウザで http://127.0.0.1:5000/ を開きます。このアプリは **ローカル専用**（`127.0.0.1`）です。インターネット公開や複数人同時編集は想定していません。`file://` で HTML を直接開くと API を呼べないので、必ずこのサーバー経由で開いてください。

タスクの追加・編集・削除、バーのドラッグ、進捗ハンドルの操作、プロジェクトの追加・名前変更・削除はすべて `data/tasks.json` に保存されます。このファイルは Git に含めません。初回起動時に `data/tasks.example.json` をコピーして作ります。

保存のたびに直前の内容を `data/backups/` へ最大 10 件残します。データが壊れたときは次のいずれかで戻せます。

```bash
# 直近のバックアップから戻す
cp data/backups/tasks-YYYYMMDD-HHMMSS.json data/tasks.json

# サンプルからやり直す
cp data/tasks.example.json data/tasks.json
```
