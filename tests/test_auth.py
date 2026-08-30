import json
import tempfile
import unittest
from pathlib import Path

import app as app_module
from tests.support import TEST_USER, make_client, with_user


class AuthTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.data_path = root / "tasks.json"
        app_module.DATA_PATH = self.data_path
        app_module.EXAMPLE_PATH = root / "missing.json"
        app_module.BACKUP_DIR = root / "backups"
        app_module.app.secret_key = "test-secret"

    def tearDown(self):
        self.tmp.cleanup()

    def write_payload(self, payload):
        self.data_path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    def read_disk(self):
        return json.loads(self.data_path.read_text(encoding="utf-8"))

    def guest_client(self):
        return make_client(user_id=None)

    def test_unauthenticated_api_is_401(self):
        self.write_payload({"projects": [], "effort": []})
        client = self.guest_client()
        response = client.get("/api/projects")
        self.assertEqual(response.status_code, 401)

    def test_root_without_users_goes_to_setup(self):
        client = self.guest_client()
        response = client.get("/", follow_redirects=False)
        self.assertEqual(response.status_code, 302)
        self.assertTrue(response.headers["Location"].endswith("/setup"))

    def test_setup_page_has_no_password(self):
        client = self.guest_client()
        response = client.get("/setup")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertIn("アカウントを作ってはじめる", html)
        self.assertNotIn("パスワード", html)
        self.assertNotIn('type="password"', html)

    def test_setup_creates_first_user_and_attaches_effort(self):
        self.write_payload(
            {
                "version": 1,
                "projects": [
                    {
                        "id": "p1",
                        "name": "案件A",
                        "tasks": [
                            {
                                "id": "t1",
                                "name": "設計",
                                "start": "2026-08-03",
                                "end": "2026-08-07",
                                "progress": 0,
                                "dependencies": "",
                                "row_type": "task",
                            }
                        ],
                        "days_off": [],
                    }
                ],
                "effort": [
                    {
                        "id": "e1",
                        "date": "2026-08-04",
                        "task_id": "t1",
                        "planned": 2,
                        "hours": 2,
                        "note": "",
                    }
                ],
            }
        )
        client = self.guest_client()
        client.get("/setup")
        response = client.post(
            "/setup",
            json={
                "login": "Alice",
                "name": "最初の人",
            },
            headers={"Accept": "application/json"},
        )
        self.assertEqual(response.status_code, 201)
        body = response.get_json()
        self.assertEqual(body["login"], "alice")
        self.assertEqual(body["name"], "最初の人")
        self.assertNotIn("password", body)
        self.assertNotIn("password_hash", body)
        disk = self.read_disk()
        self.assertEqual(disk["version"], 2)
        self.assertEqual(len(disk["users"]), 1)
        self.assertNotIn("password", disk["users"][0])
        self.assertNotIn("password_hash", disk["users"][0])
        self.assertEqual(disk["effort"][0]["user_id"], disk["users"][0]["id"])
        self.assertEqual(disk["projects"][0]["id"], "p1")
        home = client.get("/")
        self.assertEqual(home.status_code, 200)

    def test_login_page_renders(self):
        self.write_payload(with_user({"projects": [], "effort": []}))
        client = self.guest_client()
        response = client.get("/login")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertIn("この作業場に入るには、アカウントが必要です。", html)
        self.assertIn("入る", html)
        self.assertNotIn("page-shell", html)
        self.assertNotIn("パスワード", html)
        self.assertNotIn('type="password"', html)

    def test_unknown_login_is_rejected(self):
        self.write_payload(with_user({"projects": [], "effort": []}))
        client = self.guest_client()
        client.get("/login")
        response = client.post(
            "/api/session",
            json={"login": "nobody"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"], "ログイン ID が違います。")

    def test_stopped_user_cannot_login(self):
        stopped = dict(TEST_USER)
        stopped["active"] = False
        self.write_payload(with_user({"projects": [], "effort": []}, stopped))
        client = self.guest_client()
        client.get("/login")
        response = client.post(
            "/api/session",
            json={"login": "alice"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"], "このアカウントは停止されています。")

    def test_login_and_logout(self):
        self.write_payload(with_user({"projects": [], "effort": []}))
        client = self.guest_client()
        client.get("/login")
        entered = client.post(
            "/api/session",
            json={"login": "alice"},
        )
        self.assertEqual(entered.status_code, 200)
        self.assertEqual(entered.get_json()["login"], "alice")
        self.assertEqual(client.get("/api/projects").status_code, 200)
        client.delete("/api/session")
        self.assertEqual(client.get("/api/projects").status_code, 401)
        home = client.get("/", follow_redirects=False)
        self.assertEqual(home.status_code, 302)
        self.assertIn("/login", home.headers["Location"])

    def test_legacy_password_hash_is_dropped_on_load(self):
        hashed = dict(TEST_USER)
        hashed["password_hash"] = "pbkdf2:sha256:legacy"
        self.write_payload(with_user({"projects": [], "effort": []}, hashed))
        client = make_client()
        response = client.get("/api/users")
        self.assertEqual(response.status_code, 200)
        user = response.get_json()["users"][0]
        self.assertEqual(user["login"], "alice")
        self.assertNotIn("password_hash", user)
        disk = self.read_disk()
        self.assertNotIn("password_hash", disk["users"][0])
        self.assertEqual(disk["users"][0]["login"], "alice")


class EffortOwnershipTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        app_module.DATA_PATH = root / "tasks.json"
        app_module.EXAMPLE_PATH = root / "missing.json"
        app_module.BACKUP_DIR = root / "backups"
        other = {
            "id": "u2",
            "login": "bob",
            "name": "Bob",
            "active": True,
        }
        payload = with_user(
            {
                "projects": [
                    {
                        "id": "p1",
                        "name": "案件A",
                        "tasks": [
                            {
                                "id": "t1",
                                "name": "設計",
                                "start": "2026-08-03",
                                "end": "2026-08-07",
                                "progress": 0,
                                "dependencies": "",
                                "row_type": "task",
                            }
                        ],
                        "days_off": [],
                    }
                ],
                "effort": [
                    {
                        "id": "other-row",
                        "date": "2026-08-04",
                        "task_id": "t1",
                        "user_id": "u2",
                        "hours": 3,
                        "planned": None,
                        "note": "",
                    }
                ],
            }
        )
        payload["users"].append(other)
        app_module.DATA_PATH.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        self.client = make_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_cannot_patch_someone_elses_daily_row(self):
        response = self.client.patch(
            "/api/effort/other-row",
            json={"hours": 1},
        )
        self.assertEqual(response.status_code, 400)
        board = self.client.get("/api/effort").get_json()
        other = next(row for row in board["effort"] if row["id"] == "other-row")
        self.assertEqual(other["hours"], 3)
        self.assertEqual(other["user_id"], "u2")

    def test_post_attaches_session_user(self):
        response = self.client.post(
            "/api/effort",
            json={"date": "2026-08-03", "task_id": "t1", "hours": 1, "user_id": "u2"},
        )
        self.assertEqual(response.status_code, 201)
        body = response.get_json()
        self.assertEqual(body["user_id"], "u1")
        self.assertEqual(body["hours"], 1)


if __name__ == "__main__":
    unittest.main()
