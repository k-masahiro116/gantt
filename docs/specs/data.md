# データ契約 設計

**目的**: 保存データの形、日付の往復、ライブラリの置き場、壊したときに気づくテストを 1 つの契約にする。画面の出すものは決めない。  
**分類**: 設計仕様  
**種類**: 機能設計（Wave 4。データと回帰）  
**続き**: 思想の次の波は [設計思想](../philosophy/strategy.md)。工数のフィールドは [工数](./effort.md)。文書の役割は [設計資料](../README.md)。

日付: 2026-08-26  
対象アプリ: 日程管理ガントチャート  
参照: [設計思想](../philosophy/strategy.md) / [UI/UX 精査](../rules/ux-review.md) / [工数](./effort.md)

---

3 トップの出すものは揃っている。足りないのは、形を触ったときに壊したと分かることである。工数スキーマはすでに入っている。JSON の版は無い。チャートは CDN である。プロジェクト系の API テストは無い。

この文書が Wave 4 の正である。色・担当・複製・CSV は書かない。ガターの `+` も書かない。アカウントは Wave 7 で `version: 2` にする。この文書の `1` の意味は残し、§12 に版の上げ方を足す。

---

## 1. 何の契約か

| | 画面の仕様 | この契約 |
|---|---|---|
| 問いに答える | 何を出して、何を押すか | 何が残り、何が日付で、何が落ちたら失敗か |
| 主操作 | クリック、ドラッグ | 読み込み、保存、テスト |
| 役割 | 玄関 / 作業場 / 工数 | データの土台 |

第 4 のトップは作らない。新しい URL は作らない。新しい画面トークンは足さない。

---

## 2. 出すもの / 出さないもの

**出す（v1）**

- ルートの `version`（整数。いまの形は `1`）
- 日付は保存も API も `YYYY-MM-DD`（暦日。瞬間時刻ではない）
- Frappe Gantt 1.2.2 を `static/vendor/` に同梱し、チャートはそこから読む
- `pytest` で主要 API が落ちると分かるテスト

**出さない**

- 色、担当、複製、CSV、ガターの `+` メニュー
- スペーサー構造の再設計、未知フィールドの完全保存
- 複数タブの上書き検知、E2E
- Flatpickr の vendor 化（この波は Frappe だけ）
- 認証の画面と `users[]`（Wave 7。[ログイン](./login.md)。版は §12）

---

## 3. `version`

ルートに整数で持つ。プロジェクトやタスクの中には置かない。

```json
{
  "version": 1,
  "projects": [],
  "effort": [],
  "effort_pins": [],
  "effort_routines": [],
  "effort_project_plans": []
}
```

| 場合 | 扱い |
|---|---|
| キーが無い | `1` とみなす。いま動いているファイル（工数スキーマ込み）と同じ形 |
| `1` | Wave 4 の形。正規化して読む |
| 整数で、実装の CURRENT より大きい | 読まない。保存もしない。エラーは「このデータは新しい版です」 |
| 整数でない / `1` 未満 | 読まない。保存もしない。エラーは「version が不正です」 |

`1` の意味は Wave 4 終了時の形である。`projects[]`（`tasks` と `days_off`）、`effort[]`、`effort_pins[]`、`effort_routines[]`。Wave 8 の `effort_project_plans[]` は `1` のまま足す（無いキーは `[]`）。Wave 7 で `2` にする（§12）。案件の任意 `closed` は [案件の完了](./project-close.md)。`true` のときだけ残す。案件の任意 `start` / `end` も同じ（`YYYY-MM-DD`。無い・空はキーを残さない）。版は上げない。Wave 4 の実装では版を上げない。

無い `version` は、次の `save_payload` で `1` を書く。起動のたびにライブ JSON を version のためだけに書き換えない。既に正規化の保存が走るとき（休暇のタスクからの移行、工数の不正日削除）は、その保存に `version` を含める。

`tasks.example.json` にも `version: 1` を書く。

正規化は今どおり、知っているキーだけを組み立ててよい。未知キーを残す約束はこの波ではしない。

---

## 4. 日付

保存と API の日付は **その土地の暦日** である。`YYYY-MM-DD` だけを許す。タイムゾーン付きの瞬間（`Z` やオフセット）は保存しない。

| 経路 | 規則 |
|---|---|
| Python | いまどおり `date.fromisoformat`。通った文字列をそのまま返す |
| フロントが `Date` を持つとき | `getFullYear` / `getMonth` / `getDate` で組む。`toISOString()` は使わない |
| フロントが文字列を持つとき | `-` で年・月・日に分ける。`new Date("2026-08-03")` は使わない（UTC 午前 0 時になり、ローカルでは前日になりうる） |
| 画面の `YYYY/MM/DD` | 割り当てダイアログの表示だけ。[割り当て](./effort-assign.md)。保存は `YYYY-MM-DD` |

Frappe の `on_date_change` が渡す `Date` も、同じローカル暦日に直して PATCH する。ドラッグして保存し、再読込した開始日・終了日はドラッグ前の暦日と同じか、利用者が動かした暦日である。1 日ずれてはいけない。

「今日」は端末のローカル日付 `YYYY-MM-DD`。ダッシュボード・工数と同じ。

---

## 5. 旧形式の読み込み

読むときに正規化する。版は上げない。

| 入力 | 結果 |
|---|---|
| `{ "tasks": [ ... ] }`（`projects` が無い） | 1 件のプロジェクト「サイト公開プロジェクト」（id `site-launch`）へ移す |
| タスクの `row_type` が `leave` / `holiday` | `days_off` へ移す。タスクではない |
| `effort` が無い | `[]` |
| `effort_pins` / `effort_routines` / `effort_project_plans` / `effort_user_plans` / `project_assignments` が無い | `[]` |
| `project_assignments` の `month` が無い・不正 | 今日の `YYYY-MM` |
| `version` が無い | §3 のとおり `1` |
| プロジェクトの `closed` が `true` 以外 | 未終了。キーを残さない |
| プロジェクトの `start` / `end` | 任意。`YYYY-MM-DD`。無い・空・不正は未設定。キーを残さない |

正規化後に形が変わったときだけ保存する（いまの休暇移行・不正な工数日と同じ）。ライブの `data/tasks.json` は手で上書きしない。

---

## 6. ライブラリ

チャートに使う Frappe Gantt **1.2.2** だけを同梱する。

| ファイル | 置き場 |
|---|---|
| CSS | `static/vendor/frappe-gantt/frappe-gantt.css` |
| JS | `static/vendor/frappe-gantt/frappe-gantt.umd.js` |

`index.html` は jsDelivr の Frappe を読まない。同じメジャーの別 URL へフォールバックしない。オフラインでもガントの CSS/JS が当たる。

Flatpickr 4.6.13 は、この波では CDN のままにする。工数の割り当てにだけ使う。チャートの土台ではない。

バージョン番号 1.2.2 は変えない。Frappe 本体を改造しない。

---

## 7. 回帰テスト

既存の工数テストは残す。足すのは次である。フロントの E2E は書かない。

| 項目 | 落ちたら失敗 |
|---|---|
| プロジェクト CRUD | 追加・改名・削除ができる。削除で配下タスクと、そのタスクの `effort` が消える |
| タスクのプロジェクト分離 | 案件 A のタスク ID を案件 B の依存にできない |
| 循環依存 | 保存できず、エラーメッセージがある |
| 旧 `{ "tasks": [] }` | 読んだあと `projects` が 1 件ある。名前は「サイト公開プロジェクト」 |
| `version` | `version` 無しのファイルを読んで保存すると `1` がある。`2` のファイルは 4xx/5xx で、中身を上書きしない |
| 日付 | API に `YYYY-MM-DD` を渡すと、同じ文字列で返る。不正な日付は 400 |
| 工数 | いまの `tests/test_effort.py` が通る |

テストはテンポラリの JSON を使う。ライブの `data/tasks.json` は触らない。

---

## 8. 実装の切り方

見た目の確認は本番のプロジェクト管理（ドラッグで日付がずれないこと）と、オフライン相当（CDN を切ってもチャートが出ること）で行う。新しい画面は作らない。

1. `docs/specs/data.md` — この文書（正）
2. `tests/test_api.py`（名前は実装時に決めてよい）— §7
3. `app.py` — `version` の読み書きと未知版の拒否。正規化の組み立てに `version` を含める
4. `static/js/util.js` — 文字列日付を UTC 経由で `Date` にしない
5. `static/html/index.html` — Frappe を vendor から読む
6. `static/vendor/frappe-gantt/` — 1.2.2 の CSS と UMD
7. `data/tasks.example.json` — `version: 1`
8. README のデータの形に `version` と vendor を 1 節で足す

ライブの `data/tasks.json` は手で上書きしない。

---

## 9. やらないこと（この波）

- 担当者・種別色・プロジェクト複製・CSV（Wave 5）
- ガターの `+` から空行 / タスクを選ぶ（Wave 3 の残り）
- スペーサーを別配列にする
- 複数タブ同期、履歴 UI、ゴミ箱
- Flatpickr の同梱、favicon、E2E
- 認証、DB、公開サーバー（アカウントは Wave 7。この波では入れない）

---

## 10. 受け入れ条件

- 保存後の JSON のルートに `"version": 1` がある
- `version` が無い既存ファイルを開いて保存すると `1` が付く。中身の案件・工数は消えない
- `"version": 2` のファイルは読めない。ファイルは上書きされない
- タスクの開始日を API で `2026-08-03` のまま返す。ドラッグ保存のあと、再読込しても 1 日ずれない
- `projects` が無い旧ファイルは「サイト公開プロジェクト」1 件になる
- 循環依存は保存できない
- 別プロジェクトのタスクを依存先にできない
- `pytest` が §7 で落ちると分かる。既存の工数テストも通る
- ネットワーク無しでもガントの CSS と JS が当たる（`static/vendor/`）
- 3 トップの枠・主 CTA・色の意味は変えない
- ライブの `data/tasks.json` を手で書き換えていない

---

## 11. 決めたこと（2026-08-26）

1. Wave 4 の仕様はこの文書 1 本。画面設計は足さない
2. いまの形を `version: 1` とする。無いファイルも `1`
3. 大きい版は読まない。黙って下げない
4. 日付は暦日文字列。`Date` の UTC 経由は禁止
5. vendor 化するのは Frappe 1.2.2 だけ
6. テストは API。E2E は後回し
7. 実タスクの任意キーは [工程の色・担当](./task-meta.md)。アカウントは Wave 7 で §12

---

## 12. `version: 2`（Wave 7）

Wave 7 で CURRENT を `2` にする。画面の正は [ログイン](./login.md) と [ユーザー](./users.md)。

```json
{
  "version": 2,
  "users": [],
  "projects": [],
  "effort": [],
  "effort_pins": [],
  "effort_routines": [],
  "effort_project_plans": [],
  "effort_user_plans": [],
  "project_assignments": []
}
```

| 場合 | 扱い |
|---|---|
| `1` またはキー無し | 読んで正規化する。`users` が無ければ `[]`。3 トップは門へ。`2` を書くのは最初の人を作った保存 |
| `2` | `users[]` と工数の `user_id` を含む形 |
| `3` 以上 | 読まない。保存もしない |

`effort[].user_id` は [工数](./effort.md)。無い行は、最初の人の id を付ける。パスワードは持たない。既存の `users[].password_hash` は正規化で落とす。`role` は持たない。`effort_project_plans[]` は Wave 8。`effort_user_plans[]` は Wave 9（[人別割当](./project-effort.md)）。`project_assignments[]` は [プロジェクト割当](./user-assign.md)。行は `{ project_id, user_id, month }`。無いキーは `[]`。`month` が無い・不正な行は今日の `YYYY-MM`。版は上げない。実タスクの任意キー `assignee` / `color` は [工程の色・担当](./task-meta.md)。無いものは空。いずれも無いキーは空または `[]`。版は上げない。

受け入れ（Wave 7）:

- 最初の人の作成後、ルートが `"version": 2` である
- `"version": 3` のファイルは読めない。上書きしない
- `users[]` が保存され、パスワードが無い
- 既存の工数テストは、ログイン済みのクライアントで通る

