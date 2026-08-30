# 日程管理ガントチャート

Python で動く日程管理 Web アプリです。構成は **門**（ログイン）と、作業の **ダッシュボード**、**プロジェクト管理**、**工数管理** です。案件は作業場で共有し、工数は人に紐づけて残し、案件別・人別に足します。

| 構成 | 役割 | 入口 |
|---|---|---|
| 初期設定 / ログイン | 誰がこの作業場を開くか | `/setup` / `/login` |
| ダッシュボード | 複数案件を見て、今日どれを開くかを決める玄関 | `/` |
| プロジェクト管理 | 1 件の案件を直す作業場。ガント / カレンダー / タスク / 工数と、右の人別割当・タイムライン | `/project/<id>` |
| 工数管理 | 暦月で、人ごとの時間を記録する | `/effort` |
| ユーザー | この作業場に誰がいるか | `/users` |

プロジェクト管理のチャートは [Frappe Gantt](https://github.com/frappe/gantt) です。フロントの描画は [コピペ de UI のガントチャートサンプル](https://copipe-de-ui.net/examples/chart-gantt-1) をベースに、Python 側でデータを持ち、閲覧・追加・更新します。

## 参考実装

- サンプル: https://copipe-de-ui.net/examples/chart-gantt-1
- カレンダー: https://copipe-de-ui.net/examples/date-calendar-1
- タイムライン: https://copipe-de-ui.net/examples/data-timeline-1
- 開始日・終了日連動: https://copipe-de-ui.net/examples/form-datepicker-5（工数の割り当て・作るモード。Flatpickr 4.6.13）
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

ダッシュボードで今日開く案件が分かり、プロジェクト管理で期間・進捗・依存を直せて、工数管理で今月どこに時間を使ったかが見えること。ドラッグや記録の結果はサーバーに保存し、再読み込みしても同じ状態であること。

## 想定構成

```
ブラウザ
  ├── 門（初期設定 / ログイン）
  ├── ダッシュボード（玄関）
  ├── プロジェクト管理（ガント / カレンダー / タスク / 工数 + 人別割当 / タイムライン）
  ├── 工数管理（案件の月次計画と日次の記録）
  └── ユーザー
        └── Flask（JSON API・セッション）
              └── data/tasks.json
```

- **フロント**: HTML / CSS / バニラ JavaScript。プロジェクト管理のチャートは Frappe Gantt 1.2.2（`static/vendor/frappe-gantt/` に同梱）
- **バックエンド**: Python（Flask）
- **データ**: プロジェクトとタスク、休暇・休日、工数の実績を 1 つの JSON で持つ

`fetch` は `file://` では動かないため、Python の開発サーバー経由（`http://`）で開きます。

## データの形

プロジェクトごとにタスクを持ちます。日付は `YYYY-MM-DD`、依存関係は**同じプロジェクト内**の先行タスク ID をカンマ区切りにします。進捗と依存関係は初期から必須フィールドとして扱います（依存がない場合は空文字）。

```json
{
  "version": 1,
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

既存の `{ "tasks": [...] }` 形式のファイルは、読み込み時に「サイト公開プロジェクト」へ自動で移します。`version` キーが無いファイルも版 `1` として扱い、次に保存すると `"version": 1` が付きます。最初のアカウントを作ると `"version": 2` になり、`users[]` と工数の `user_id` が付きます。`3` 以上は読みません。詳細は [docs/specs/data.md](./docs/specs/data.md)。

| フィールド | 必須 | 説明 |
|---|---|---|
| `version` | 保存後はあり | データ契約の版。アカウントがあると `2`。詳細は [docs/specs/data.md](./docs/specs/data.md) |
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
| `assignee` | いいえ | 担当の任意文字列。80 文字以内。空は未設定。アカウントには繋がない |
| `color` | いいえ | バーの種別。`teal` / `green` / `purple` / `slate` / `pink`。空は青 |

休暇・休日（`days_off`）:

| フィールド | 必須 | 説明 |
|---|---|---|
| `id` | はい | 一意な ID |
| `kind` | はい | `leave`（休暇）または `holiday`（休日） |
| `name` | はい | 表示名 |
| `start` | はい | 開始日 |
| `end` | はい | 終了日 |

工数の実績（`effort`。プロジェクトの外。案件横断のため）:

| フィールド | 必須 | 説明 |
|---|---|---|
| `id` | はい | 一意な ID |
| `user_id` | はい | 書いた人。既存行は最初の人へ移す |
| `date` | はい | `YYYY-MM-DD` |
| `task_id` | はい | 既存の実タスク |
| `planned` | いいえ | その日の計画時間。0 以上 24 以下。0.25 刻み |
| `hours` | いいえ | その日の実績時間。0 以上 24 以下。0.25 刻み |
| `note` | いいえ | 短いメモ |

同じ日・同じタスクは 1 行です。案件 × 月の計画は `effort_project_plans` に別途残します。形の詳細は [docs/specs/effort.md](./docs/specs/effort.md) です。

## 画面

アプリは次の 3 つでできています。工数管理はプロジェクト管理の第 4 タブにはしません。

### ダッシュボード（`/`）

今日の日付、遅延・今日の件数、今日やること、プロジェクトカード（**進行中だけ**）。右列に工数計画（枠をクリックすると工数管理へ）と見通し。画面の行き来はヘッダー左の切替（ダッシュボード / プロジェクト管理 / 工数管理 / ユーザー）です。案件の追加はプロジェクト一覧の末尾です。終了・再開はここではしません。日程はここでは変えません。

### プロジェクト管理（`/project/<id>`）

1 件の案件を直す作業場です。ヘッダー左の切替で「プロジェクト管理」が出っ張ります。案件名はセレクト。

1. **ガント**（`/project/<id>`）: チャート、日 / 週 / 月、「今日へ」、タスク追加
2. **カレンダー**（`/project/<id>/calendar`）: 月カレンダー。日付から予定の確認、休暇・休日の追加
3. **タスク**（`/project/<id>/tasks`）: 一覧。編集・削除・上下の並び替え
4. ツールバーの「ガント | カレンダー | タスク」で切り替える。3 つは同時に出さない
5. 右上の「人別割当」でこの案件・この月の時間を人へ割り当てる。時計アイコンで開始日順の時系列。同時には出さない
6. 改名・複製・CSV 書き出し・削除は「…」メニュー。主ボタンは「タスクを追加」のまま
7. バーをクリックして詳細、詳細の Edit で編集。ドラッグで日程変更。色と担当はモーダルで残す
8. 休暇・休日はタスクにしない。ガントでは土日と同じ縦の背景色
9. ガント左の **+** から空行かタスクをその位置に追加（空行クリックでタスク化、× で削除）。ツールバーの「タスクを追加」は末尾
10. 削除後は「元に戻す」で取り消し可能

### 工数管理（`/effort`）

記録はログインした自分の行です。画面は開いている人の 1 枚です。ダッシュボードの「工数管理」は自分の `/effort`、ほかの人は `/effort/<id>` とユーザー一覧の行から開きます。割り当て案件数は、開いている人がその月に所属している案件だけを出します。案件ごとの月次計画はその表で残します。人ごとの案件月次割当はプロジェクト管理の人別割当で入れ、工数管理の月の目安ではその人へ割り当てた案件だけを見ます。作業場全体の合計はダッシュボードです。月次計画からタスクを割り当てられます。定型の名前は月の目安と月次計画でクリックして直します。正は [docs/specs/effort.md](./docs/specs/effort.md)。

読み込み中・保存中・失敗時はステータスを出します。小画面ではガントを横スクロールできます。デスクトップでの利用を想定しています。

## API

| メソッド | パス | 内容 |
|---|---|---|
| `GET` | `/api/dashboard` | ダッシュボード用。各プロジェクト（`closed` 含む）とタスク配列 |
| `GET` | `/api/projects` | プロジェクト一覧（`{ "projects": [{ "id", "name", "task_count", "closed", "start", "end" }] }`） |
| `POST` | `/api/projects` | プロジェクトの追加（`name`） |
| `PATCH` | `/api/projects/<id>` | プロジェクト名、完了（`closed`）、開始日・終了日（`start` / `end`）の変更 |
| `DELETE` | `/api/projects/<id>` | プロジェクト削除（配下のタスクも削除） |
| `POST` | `/api/projects/<id>/duplicate` | 案件の複製。工程だけコピー。201 |
| `GET` | `/api/projects/<id>/csv` | 実タスクの CSV（UTF-8 BOM） |
| `GET` | `/api/tasks?project_id=` | 指定プロジェクトのタスク一覧と `days_off` |
| `POST` | `/api/tasks` | タスクまたは空行の追加。`project_id` と、任意で `index`・`assignee`・`color` を指定 |
| `PATCH` | `/api/tasks/<id>` | 日程・名前・進捗・依存関係・並び順（`index`）・担当・色の更新 |
| `DELETE` | `/api/tasks/<id>` | タスク削除 |
| `POST` | `/api/days-off` | 休暇・休日の追加（`project_id`, `kind`, `name`, `start`, `end`） |
| `PATCH` | `/api/days-off/<id>` | 休暇・休日の更新 |
| `DELETE` | `/api/days-off/<id>` | 休暇・休日の削除 |
| `GET` | `/api/effort` | 案件横断の工数。任意で `from` / `to`。`effort`（`user_id` 付き）、`users`、`me`、ピン、定型、案件計画、人別割当、所属、案件と実タスク、`days_off`、祝日 |
| `POST` | `/api/effort` | 同じ日・同じタスク・同じ人を upsert。`user_id` はセッション。任意で `planned` / `hours` / `note` |
| `PATCH` | `/api/effort/<id>` | 自分の行の更新。他人の日次は 400 |
| `DELETE` | `/api/effort/<id>` | 自分の行を削除 |
| `POST` | `/api/effort-pins` | その月の表にタスクを割り当て（`month`, `task_id`） |
| `DELETE` | `/api/effort-pins` | その月のピンを外す（`month`, `task_id`） |
| `POST` | `/api/effort-routines` | 工数だけの定型を追加（`name`）。プロジェクト管理には出ない |
| `PATCH` | `/api/effort-routines/<id>` | 定型の名前を更新。`id` は変えない。プロジェクト管理には出ない |
| `POST` | `/api/effort-project-plans` | 案件 × 月の計画を upsert（`project_id`, `month`, `hours`）。空なら消す |
| `POST` | `/api/effort-user-plans` | 案件 × 人 × 月の割当を upsert（`project_id`, `user_id`, `month`, `hours`）。空なら消す。停止中は 400 |
| `GET` | `/api/session` | ログイン中の `{ id, login, name }`。未ログインは 401 |
| `POST` | `/api/session` | ログイン（`login`） |
| `DELETE` | `/api/session` | ログアウト |
| `GET` | `/api/users` | 一覧 |
| `POST` | `/api/users` | 追加（`login`, `name`） |
| `PATCH` | `/api/users/<id>` | 表示名・停止 |
| `GET` | `/api/project-assignments` | 所属の一覧（`{ "assignments": [{ "project_id", "user_id", "month" }] }`）。全月 |
| `PUT` | `/api/project-assignments` | その月の所属を付ける／外す（`project_id`, `user_id`, `month`, `assigned`）。停止中と完了は 400 |

画面は `GET /setup` が初期設定、`GET /login` がログイン、`GET /` がダッシュボード、`GET /effort` が工数管理（自分）、`GET /effort/<id>` がその人の工数管理、`GET /users` がユーザー、`GET /projects` が一覧、`GET /project/<id>` がプロジェクト管理です。作業画面は同じ HTML を返します。未ログインの HTML は門へ、API は 401 です。3 画面の枠は [docs/specs/chrome.md](./docs/specs/chrome.md)、工数管理の本体は [docs/specs/effort.md](./docs/specs/effort.md) です。

## 設計資料

起動方法・データ・API はこの README。設計の地図は [docs/README.md](docs/README.md) です。分類は次の 4 つです。

| 分類 | フォルダ | 目的 |
|---|---|---|
| 設計思想 | [docs/philosophy/](./docs/philosophy/) | 何の道具か・北極星・やらないこと・次の波（[strategy.md](./docs/philosophy/strategy.md)） |
| 設計規則 | [docs/rules/](./docs/rules/) | クリック・色・ボタンでやってよいこと（[ux-review.md](./docs/rules/ux-review.md)）。仕様の型は [spec-template.md](./docs/rules/spec-template.md) |
| 設計仕様 | [docs/specs/](./docs/specs/) | 画面・機能の出すもの。枠は [chrome.md](./docs/specs/chrome.md)。本体は [dashboard.md](./docs/specs/dashboard.md) / [timeline.md](./docs/specs/timeline.md) / [effort.md](./docs/specs/effort.md) / [effort-assign.md](./docs/specs/effort-assign.md)。門は [login.md](./docs/specs/login.md)。ユーザーは [users.md](./docs/specs/users.md)。データの版は [data.md](./docs/specs/data.md) |
| 開発の経緯 | [docs/history/](./docs/history/) | 終わった波（[waves.md](./docs/history/waves.md)）と当時の棚卸し（[improvements.md](./docs/history/improvements.md)） |

## ディレクトリ

```
gantt/
├── README.md              # 動かし方・データ・API
├── app.py                 # Python エントリ
├── requirements.txt
├── docs/
│   ├── README.md          # 設計資料の地図（4 分類）
│   ├── philosophy/        # 設計思想
│   │   └── strategy.md
│   ├── rules/             # 設計規則
│   │   ├── ux-review.md
│   │   └── spec-template.md
│   ├── specs/             # 設計仕様
│   │   ├── chrome.md
│   │   ├── dashboard.md
│   │   ├── timeline.md
│   │   ├── effort.md
│   │   ├── effort-assign.md
│   │   ├── login.md
│   │   ├── users.md
│   │   └── data.md
│   └── history/           # 開発の経緯
│       ├── waves.md
│       └── improvements.md
├── data/
│   ├── tasks.example.json # 初回用のサンプル
│   ├── tasks.json         # 保存データ（Git 管理外。起動後に更新される）
│   └── backups/           # 保存直前の世代バックアップ（Git 管理外）
└── static/
    ├── html/              # 画面・ダイアログ（Flask が index.html に組み合わせる）
    │   ├── index.html
    │   ├── setup.html
    │   ├── login.html
    │   ├── dashboard.html
    │   ├── effort.html
    │   ├── users.html
    │   ├── projects.html
    │   ├── workspace.html
    │   ├── gantt.html
    │   ├── calendar.html
    │   ├── tasks.html
    │   └── timeline.html
    ├── css/               # base / dashboard / effort / gantt / calendar / tasks / timeline / users / projects / modal
    ├── js/                # 機能ごとのスクリプト。起動は app.js
    └── vendor/
        └── frappe-gantt/  # Frappe Gantt 1.2.2（オフライン用）
```

## テスト

API の回帰テストは `tests/` にあります。ライブの `data/tasks.json` は触りません。

```bash
cd gantt
.venv/bin/python -m unittest discover -s tests -v
```

## 起動方法

Python 3.10 以降を想定しています。

```bash
cd gantt
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python app.py
```

ブラウザで http://127.0.0.1:5000/ を開きます。このアプリは **ローカル専用**（`127.0.0.1`）です。インターネット公開は想定していません。`file://` で HTML を直接開くと API を呼べないので、必ずこのサーバー経由で開いてください。

**最初にアカウントを作ります。** アカウントが 0 件なら `/setup`（初期設定）になります。1 件以上あれば `/login` です。パスワードは使いません。ログイン ID だけで入ります。作業の 3 トップと API はログインした人だけが使えます。二人目以降はダッシュボードの「ユーザー」から足します。仕様は [docs/specs/login.md](./docs/specs/login.md) と [docs/specs/users.md](./docs/specs/users.md) です。

タスクの追加・編集・削除、バーのドラッグ、進捗ハンドルの操作、プロジェクトの追加・名前変更・削除はすべて `data/tasks.json` に保存されます。このファイルは Git に含めません。初回起動時に `data/tasks.example.json` をコピーして作ります。サンプルからやり直すとアカウントも消えるので、もう一度初期設定します。

保存のたびに直前の内容を `data/backups/` へ最大 10 件残します。データが壊れたときは次のいずれかで戻せます。

```bash
# 直近のバックアップから戻す
cp data/backups/tasks-YYYYMMDD-HHMMSS.json data/tasks.json

# サンプルからやり直す
cp data/tasks.example.json data/tasks.json
```
