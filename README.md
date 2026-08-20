# 日程管理ガントチャート

Python で動く日程管理 Web アプリです。タスクの開始日・終了日を [Frappe Gantt](https://github.com/frappe/gantt) のガントチャートで表示します。

フロントの描画は [コピペ de UI のガントチャートサンプル](https://copipe-de-ui.net/examples/chart-gantt-1) をベースにします。サンプルは静的 JSON の表示デモなので、本アプリでは Python 側でデータを持ち、閲覧・追加・更新できるようにします。

## 参考実装

- サンプル: https://copipe-de-ui.net/examples/chart-gantt-1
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
- **データ**: サンプルの `id` / `name` / `start` / `end` に加え、初期から `progress` と `dependencies` を持つ JSON を API で返す
- **Frappe 設定**: サンプルは `readonly_progress: true`。本アプリでは `false` にして進捗も編集する

`fetch` は `file://` では動かないため、Python の開発サーバー経由（`http://`）で開きます。

## タスクデータの形

Frappe Gantt が受け取る形です。日付は `YYYY-MM-DD`、依存関係は先行タスク ID をカンマ区切りにします。進捗と依存関係は初期から必須フィールドとして扱います（依存がない場合は空文字）。

```json
{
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
    },
    {
      "id": "development",
      "name": "実装",
      "start": "2026-08-20",
      "end": "2026-09-04",
      "progress": 0,
      "dependencies": "design"
    }
  ]
}
```

| フィールド | 必須 | 説明 |
|---|---|---|
| `id` | はい | タスクの一意な ID |
| `name` | はい | 表示名 |
| `start` | はい | 開始日 |
| `end` | はい | 終了日 |
| `progress` | はい | 進捗（0–100）。未着手は `0` |
| `dependencies` | はい | 先行タスクの ID。複数は `"design,content"` のようにカンマ区切り。なしは `""` |
| `row_type` | はい | `task`（通常）または `spacer`（空行）。空行は `name` 不要 |

## 画面（初期）

1. プロジェクト名とガントチャート（進捗バーと依存矢印を表示）
2. Day / Week / Month 切替（初期表示は Week、スクロール位置は最初のタスク）
3. 「タスクを追加」でモーダルを開き、名前・開始日・終了日・進捗・依存先を入力
4. ガント左の **+** で上・下・タスクの間に空行を追加（空行クリックでタスク追加、× で削除）
5. タスク一覧またはチャート上のバーから編集（同じモーダル）・一覧から削除
6. バーのドラッグ / リサイズで日程変更 → API に保存
7. バー上の進捗ハンドルで `progress` を変更 → API に保存
8. 読み込み中・失敗時のステータス表示

小画面では横スクロールできるようにします。

## API

| メソッド | パス | 内容 |
|---|---|---|
| `GET` | `/api/tasks` | タスク一覧（`{ "tasks": [...] }`） |
| `POST` | `/api/tasks` | タスクまたは空行の追加。`index` で挿入位置を指定できる |
| `PATCH` | `/api/tasks/<id>` | 日程・名前・進捗・依存関係の更新（ドラッグ保存を含む） |
| `DELETE` | `/api/tasks/<id>` | タスク削除 |

画面本体は `GET /` で HTML を返します。

## ディレクトリ

```
gantt/
├── README.md
├── app.py                 # Python エントリ
├── requirements.txt
├── data/
│   └── tasks.json         # 保存データ（起動後に更新される）
└── static/
    ├── index.html
    ├── style.css
    └── script.js
```

## 起動方法

Python 3.10 以降を想定しています。

```bash
cd gantt
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python app.py
```

ブラウザで http://127.0.0.1:5000/ を開きます。`file://` で HTML を直接開くと API を呼べないので、必ずこのサーバー経由で開いてください。

タスクの追加・編集・削除、バーのドラッグ、進捗ハンドルの操作はすべて `data/tasks.json` に保存されます。
