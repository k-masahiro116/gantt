import json
import tempfile
import unittest
from pathlib import Path

import app as app_module
from tests.support import TEST_USER, make_client, with_user


class UsersApiTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.data_path = root / "tasks.json"
        app_module.DATA_PATH = self.data_path
        app_module.EXAMPLE_PATH = root / "missing.json"
        app_module.BACKUP_DIR = root / "backups"
        self.data_path.write_text(
            json.dumps(with_user({"projects": [], "effort": []}), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        self.client = make_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_get_users_page(self):
        response = self.client.get("/users")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertIn("ユーザーを追加", html)
        self.assertIn("ログアウト", html)
        self.assertIn("users-active", html)
        self.assertIn("当月工数", html)
        self.assertIn(">一覧</button>", html)
        self.assertIn("プロジェクト割当", html)
        self.assertIn('data-users-view="list"', html)
        self.assertIn('id="users-modal"', html)
        self.assertIn("task-modal-inner", html)
        css = Path(app_module.ROOT).joinpath("static", "css", "modal.css").read_text(encoding="utf-8")
        self.assertIn("#users-modal", css)
        js = Path(app_module.ROOT).joinpath("static", "js", "users.js").read_text(encoding="utf-8")
        self.assertIn('navigate("/effort/"', js)
        self.assertIn('textContent = "編集"', js)
        self.assertNotIn('textContent = "工数"', js)
        self.assertNotIn('textContent = "表示名を変える"', js)
        self.assertNotIn('textContent = "停止する"', js)

    def test_unauthenticated_users_api_is_401(self):
        guest = make_client(user_id=None)
        self.assertEqual(guest.get("/api/users").status_code, 401)

    def test_list_does_not_include_hash_or_role(self):
        response = self.client.get("/api/users")
        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertEqual(len(body["users"]), 1)
        user = body["users"][0]
        self.assertEqual(user["login"], "alice")
        self.assertEqual(user["month_hours"], 0)
        self.assertNotIn("password", user)
        self.assertNotIn("password_hash", user)
        self.assertNotIn("role", user)

    def test_add_user_can_login(self):
        created = self.client.post(
            "/api/users",
            json={"login": "bob", "name": "Bob"},
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.get_json()["login"], "bob")
        self.assertNotIn("password_hash", created.get_json())
        guest = make_client(user_id=None)
        guest.get("/login")
        entered = guest.post(
            "/api/session",
            json={"login": "bob"},
        )
        self.assertEqual(entered.status_code, 200)
        self.assertEqual(guest.get("/").status_code, 200)

    def test_cannot_stop_last_active_user(self):
        response = self.client.patch(
            "/api/users/" + TEST_USER["id"],
            json={"active": False},
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"], "最後の人は停止できません。")

    def test_duplicate_login_is_rejected(self):
        response = self.client.post(
            "/api/users",
            json={"login": "alice", "name": "別のAlice"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"], "このログイン ID は使えません。")

    def test_password_is_rejected(self):
        created = self.client.post(
            "/api/users",
            json={"login": "bob", "name": "Bob", "password": "secret12"},
        )
        self.assertEqual(created.status_code, 400)
        self.assertEqual(created.get_json()["error"], "パスワードは扱えません")
        patched = self.client.patch(
            "/api/users/" + TEST_USER["id"],
            json={"password": "secret12"},
        )
        self.assertEqual(patched.status_code, 400)
        self.assertEqual(patched.get_json()["error"], "パスワードは扱えません")

    def test_role_is_not_required_in_json(self):
        disk = json.loads(self.data_path.read_text(encoding="utf-8"))
        self.assertNotIn("role", disk["users"][0])

    def test_assign_mock_is_static_not_on_users_page(self):
        mock = self.client.get("/static/user-assign-mock.html")
        self.assertEqual(mock.status_code, 200)
        body = mock.get_data(as_text=True)
        self.assertIn("プロジェクト割当モック", body)
        self.assertIn("ユーザー一覧", body)
        self.assertIn(">一覧</button>", body)
        self.assertIn("プロジェクト割当", body)
        self.assertIn("当月工数", body)
        self.assertIn("u1: 48", body)
        self.assertIn("data-effort", body)
        self.assertIn("本番ではその人の工数管理へ行きます。", body)
        self.assertIn('id="edit-modal"', body)
        self.assertIn(">編集</button>", body)
        self.assertNotIn('href="#effort">工数</a>', body)
        self.assertNotIn("表示名を変える", body)
        self.assertNotIn("停止する", body)
        self.assertIn(' + " H"', body)
        self.assertIn('data-view="assignments"', body)
        self.assertIn("割り当てました。", body)
        self.assertIn("外しました。", body)
        self.assertIn("停止中の人には割り当てられません。", body)
        self.assertIn("Dave", body)
        self.assertNotIn("Dave（停止）", body)
        self.assertIn("return user.active;", body)
        self.assertIn("return !project.closed;", body)
        self.assertIn("進行中のプロジェクトがありません。", body)
        self.assertIn("完了した案件には割り当てられません。", body)
        self.assertNotIn('id="js-filter"', body)
        self.assertNotIn("該当する案件はありません。", body)
        self.assertIn("assign-table-wrap", body)
        self.assertIn("position: sticky", body)
        self.assertIn("overflow-x: auto", body)
        self.assertIn("min-width: 0", body)
        self.assertIn("利用者は3人", body)
        self.assertIn("fewUsers", body)
        self.assertIn('aria-label="前月"', body)
        self.assertIn('aria-label="次月"', body)
        self.assertIn("今月", body)
        self.assertIn('data-month="prev"', body)
        self.assertIn('month: "2026-08"', body)
        self.assertIn("row.month === key", body)
        self.assertNotIn("前へ", body)
        self.assertNotIn("人別割当", body)
        self.assertNotIn("timeline-toggle", body)
        page = self.client.get("/users").get_data(as_text=True)
        self.assertNotIn("プロジェクト割当モック", page)
        self.assertNotIn('data-view="assignments"', page)
        self.assertIn("当月工数", page)
        self.assertIn(">一覧</button>", page)
        js = Path(app_module.ROOT).joinpath("static", "js", "users.js").read_text(encoding="utf-8")
        self.assertIn("/users/assignments", js)


if __name__ == "__main__":
    unittest.main()
