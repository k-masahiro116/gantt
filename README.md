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
- 進捗率・依存関係（初期は対象外）

## ゴール

ブラウザで工程表を開き、タスクの期間を一覧できること。ドラッグで日付を動かしたらサーバーに保存し、再読み込みしても同じ日程が見えること。

## 想定構成

```
ブラウザ
  └── Frappe Gantt（表示・ドラッグ）
        └── Python Web アプリ（タスクの CRUD・JSON API）
              └── 保存先（まずは JSON ファイル。必要なら後から DB）
```

- **フロント**: HTML / CSS / バニラ JavaScript + Frappe Gantt（CDN）
- **バックエンド**: Python（Flask を想定。実装時に確定）
- **データ**: サンプルと同じ形の JSON を API で返す

`fetch` は `file://` では動かないため、Python の開発サーバー経由（`http://`）で開きます。

## タスクデータの形

Frappe Gantt が受け取る最小構成です。日付は `YYYY-MM-DD` です。

```json
{
  "tasks": [
    {
      "id": "requirements",
      "name": "要件整理",
      "start": "2026-08-03",
      "end": "2026-08-07"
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
| `progress` | いいえ | 進捗（0–100）。初期は使わない |
| `dependencies` | いいえ | 依存タスク ID。初期は使わない |

## 画面（初期）

1. プロジェクト名とガントチャート
2. Day / Week / Month 切替（初期表示は Week、スクロール位置は最初のタスク）
3. タスク追加フォーム（名前・開始日・終了日）
4. バーのドラッグ / リサイズで日程変更 → API に保存
5. 読み込み中・失敗時のステータス表示

小画面では横スクロールできるようにします。

## API（予定）

| メソッド | パス | 内容 |
|---|---|---|
| `GET` | `/api/tasks` | タスク一覧（`{ "tasks": [...] }`） |
| `POST` | `/api/tasks` | タスク追加 |
| `PATCH` | `/api/tasks/<id>` | 日程・名前の更新（ドラッグ保存を含む） |
| `DELETE` | `/api/tasks/<id>` | タスク削除 |

画面本体は `GET /` で HTML を返します。

## ディレクトリ（予定）

実装後は次の配置を想定しています。いまは README のみです。

```
gantt/
├── README.md
├── app.py                 # Python エントリ
├── requirements.txt
├── data/
│   └── tasks.json         # 初期データ
└── static/
    ├── index.html
    ├── style.css
    └── script.js
```

## これからやること

1. Flask で静的ファイルと `/api/tasks` を返す
2. サンプルの HTML / CSS / JS を移植し、`data.json` の代わりに API を読む
3. `on_date_change` で PATCH して保存する
4. タスク追加・削除を画面からできるようにする

## 動かない状態について

このリポジトリはまだアプリ本体がありません。実装後に起動方法（依存関係のインストールと `python app.py` など）をここに追記します。
