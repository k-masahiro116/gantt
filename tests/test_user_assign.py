import json
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

import app as app_module
from tests.support import TEST_USER, make_client, with_user
from tests.test_chrome import page_chunk


def current_month_weekday():
    cursor = date.today().replace(day=1)
    while cursor.weekday() >= 5:
        cursor += timedelta(days=1)
    return cursor.isoformat()


def this_month():
    return app_module.current_month()


def assignment(project_id, user_id, month=None):
    return {"project_id": project_id, "user_id": user_id, "month": month or this_month()}

BOB = {
    "id": "u2",
    "login": "bob",
    "name": "Bob",
    "active": True,
}
CAROL = {
    "id": "u3",
    "login": "carol",
    "name": "Carol",
    "active": False,
}


def seed_payload():
    body = with_user(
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
                            "progress": 40,
                            "dependencies": "",
                            "row_type": "task",
                        }
                    ],
                    "days_off": [],
                },
                {
                    "id": "p2",
                    "name": "完了案件",
                    "closed": True,
                    "tasks": [
                        {
                            "id": "t2",
                            "name": "公開",
                            "start": "2026-07-01",
                            "end": "2026-07-10",
                            "progress": 100,
                            "dependencies": "",
                            "row_type": "task",
                        }
                    ],
                    "days_off": [],
                },
            ],
            "effort": [
                {
                    "id": "keep-weekday",
                    "date": current_month_weekday(),
                    "task_id": "t1",
                    "user_id": TEST_USER["id"],
                    "planned": 4,
                    "hours": 3,
                    "note": "",
                },
                {
                    "id": "old-month",
                    "date": "2025-01-06",
                    "task_id": "t1",
                    "user_id": TEST_USER["id"],
                    "planned": 8,
                    "hours": 8,
                    "note": "",
                },
            ],
            "effort_pins": [],
        }
    )
    body["users"].extend([dict(BOB), dict(CAROL)])
    return body


class UserAssignTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.data_path = root / "tasks.json"
        app_module.DATA_PATH = self.data_path
        app_module.EXAMPLE_PATH = root / "missing.json"
        app_module.BACKUP_DIR = root / "backups"
        self.data_path.write_text(
            json.dumps(seed_payload(), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        self.client = make_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_unauthenticated_is_401(self):
        guest = make_client(user_id=None)
        self.assertEqual(guest.get("/api/project-assignments").status_code, 401)
        response = guest.put(
            "/api/project-assignments",
            json={
                "project_id": "p1",
                "user_id": TEST_USER["id"],
                "month": this_month(),
                "assigned": True,
            },
        )
        self.assertEqual(response.status_code, 401)

    def test_missing_key_is_empty_and_not_written_on_get(self):
        self.client.get("/api/projects")
        disk = json.loads(self.data_path.read_text(encoding="utf-8"))
        disk.pop("project_assignments", None)
        self.data_path.write_text(
            json.dumps(disk, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        response = self.client.get("/api/project-assignments")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {"assignments": []})
        disk_after = json.loads(self.data_path.read_text(encoding="utf-8"))
        self.assertNotIn("project_assignments", disk_after)

    def test_put_and_get_assignment(self):
        created = self.client.put(
            "/api/project-assignments",
            json={
                "project_id": "p1",
                "user_id": BOB["id"],
                "month": this_month(),
                "assigned": True,
            },
        )
        self.assertEqual(created.status_code, 200)
        self.assertEqual(
            created.get_json(),
            {"assignments": [assignment("p1", "u2")]},
        )
        listed = self.client.get("/api/project-assignments")
        self.assertEqual(
            listed.get_json(),
            {"assignments": [assignment("p1", "u2")]},
        )
        removed = self.client.put(
            "/api/project-assignments",
            json={
                "project_id": "p1",
                "user_id": BOB["id"],
                "month": this_month(),
                "assigned": False,
            },
        )
        self.assertEqual(removed.get_json(), {"assignments": []})

    def test_months_are_independent(self):
        first = self.client.put(
            "/api/project-assignments",
            json={
                "project_id": "p1",
                "user_id": BOB["id"],
                "month": "2026-08",
                "assigned": True,
            },
        )
        self.assertEqual(first.status_code, 200)
        second = self.client.put(
            "/api/project-assignments",
            json={
                "project_id": "p1",
                "user_id": BOB["id"],
                "month": "2026-09",
                "assigned": True,
            },
        )
        self.assertEqual(
            second.get_json()["assignments"],
            [assignment("p1", "u2", "2026-08"), assignment("p1", "u2", "2026-09")],
        )
        removed = self.client.put(
            "/api/project-assignments",
            json={
                "project_id": "p1",
                "user_id": BOB["id"],
                "month": "2026-08",
                "assigned": False,
            },
        )
        self.assertEqual(
            removed.get_json(),
            {"assignments": [assignment("p1", "u2", "2026-09")]},
        )

    def test_put_without_month_is_400(self):
        response = self.client.put(
            "/api/project-assignments",
            json={"project_id": "p1", "user_id": BOB["id"], "assigned": True},
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.get_json()["error"],
            "month は YYYY-MM 形式で指定してください",
        )

    def test_legacy_row_gets_current_month(self):
        payload = seed_payload()
        payload["project_assignments"] = [{"project_id": "p1", "user_id": BOB["id"]}]
        self.data_path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        listed = self.client.get("/api/project-assignments")
        self.assertEqual(
            listed.get_json(),
            {"assignments": [assignment("p1", "u2")]},
        )

    def test_unknown_project_or_user_is_404(self):
        missing_project = self.client.put(
            "/api/project-assignments",
            json={
                "project_id": "missing",
                "user_id": TEST_USER["id"],
                "month": this_month(),
                "assigned": True,
            },
        )
        self.assertEqual(missing_project.status_code, 404)
        missing_user = self.client.put(
            "/api/project-assignments",
            json={
                "project_id": "p1",
                "user_id": "missing",
                "month": this_month(),
                "assigned": True,
            },
        )
        self.assertEqual(missing_user.status_code, 404)

    def test_assigned_must_be_bool(self):
        response = self.client.put(
            "/api/project-assignments",
            json={"project_id": "p1", "user_id": TEST_USER["id"], "assigned": "yes"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"], "assigned は true または false です")

    def test_stopped_user_is_400_and_row_remains(self):
        payload = seed_payload()
        payload["project_assignments"] = [assignment("p1", CAROL["id"])]
        self.data_path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        listed = self.client.get("/api/project-assignments")
        self.assertEqual(
            listed.get_json(),
            {"assignments": [assignment("p1", "u3")]},
        )
        response = self.client.put(
            "/api/project-assignments",
            json={
                "project_id": "p1",
                "user_id": CAROL["id"],
                "month": this_month(),
                "assigned": False,
            },
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"], "停止中の人には割り当てられません。")
        listed = self.client.get("/api/project-assignments")
        self.assertEqual(
            listed.get_json(),
            {"assignments": [assignment("p1", "u3")]},
        )

    def test_closed_project_is_400_and_row_remains(self):
        payload = seed_payload()
        payload["project_assignments"] = [assignment("p2", TEST_USER["id"])]
        self.data_path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        response = self.client.put(
            "/api/project-assignments",
            json={
                "project_id": "p2",
                "user_id": TEST_USER["id"],
                "month": this_month(),
                "assigned": False,
            },
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"], "完了した案件には割り当てられません。")
        listed = self.client.get("/api/project-assignments")
        self.assertEqual(
            listed.get_json(),
            {"assignments": [assignment("p2", "u1")]},
        )

    def test_duplicate_project_does_not_copy_assignments(self):
        self.client.put(
            "/api/project-assignments",
            json={
                "project_id": "p1",
                "user_id": TEST_USER["id"],
                "month": this_month(),
                "assigned": True,
            },
        )
        copied = self.client.post("/api/projects/p1/duplicate")
        self.assertEqual(copied.status_code, 201)
        new_id = copied.get_json()["id"]
        listed = self.client.get("/api/project-assignments").get_json()["assignments"]
        self.assertEqual(listed, [assignment("p1", "u1")])
        self.assertFalse(any(row["project_id"] == new_id for row in listed))

    def test_project_delete_drops_assignments(self):
        self.client.put(
            "/api/project-assignments",
            json={
                "project_id": "p1",
                "user_id": BOB["id"],
                "month": this_month(),
                "assigned": True,
            },
        )
        deleted = self.client.delete("/api/projects/p1")
        self.assertEqual(deleted.status_code, 204)
        listed = self.client.get("/api/project-assignments")
        self.assertEqual(listed.get_json(), {"assignments": []})

    def test_users_include_month_hours(self):
        users = {user["id"]: user for user in self.client.get("/api/users").get_json()["users"]}
        self.assertEqual(users["u1"]["month_hours"], 3)
        self.assertEqual(users["u2"]["month_hours"], 0)
        self.assertNotIn("project_id", users["u1"])
        self.assertNotIn("assignments", users["u1"])

    def test_assignments_do_not_hide_projects(self):
        self.client.put(
            "/api/project-assignments",
            json={
                "project_id": "p1",
                "user_id": TEST_USER["id"],
                "month": this_month(),
                "assigned": True,
            },
        )
        projects = self.client.get("/api/projects").get_json()["projects"]
        self.assertEqual({project["id"] for project in projects}, {"p1", "p2"})
        self.assertNotIn("project_assignments", self.client.get("/api/projects").get_json())
        self.assertNotIn("assignments", self.client.get("/api/users").get_json())

    def test_users_pages_have_view_controls(self):
        listed = self.client.get("/users")
        self.assertEqual(listed.status_code, 200)
        html = page_chunk(listed.get_data(as_text=True), "page-users")
        self.assertIn('data-users-view="list"', html)
        self.assertIn(">一覧</button>", html)
        self.assertIn("プロジェクト割当", html)
        self.assertIn("当月工数", html)
        self.assertIn("ユーザーを追加", html)
        self.assertIn('id="users-view-assignments"', html)
        js = Path(app_module.ROOT).joinpath("static", "js", "users.js").read_text(encoding="utf-8")
        self.assertIn("/users/assignments", js)
        self.assertNotIn("プロジェクト割当モック", html)
        self.assertNotIn("人別割当", html)
        self.assertNotIn("timeline-toggle", html)
        assigned = self.client.get("/users/assignments")
        self.assertEqual(assigned.status_code, 200)
        assign_html = page_chunk(assigned.get_data(as_text=True), "page-users")
        self.assertIn('data-users-view="assignments"', assign_html)
        self.assertIn("進行中のプロジェクトがありません。", assign_html)
        self.assertIn("assign-table-wrap", assign_html)
        self.assertIn("ユーザーを追加", assign_html)
        self.assertIn('aria-label="前月"', assign_html)
        self.assertIn('aria-label="次月"', assign_html)
        self.assertIn("users-assign-this-month", assign_html)
        self.assertIn(">今月</button>", assign_html)
        self.assertIn("month:", js)
        self.assertIn("assignMonthKey", js)
        list_html = page_chunk(listed.get_data(as_text=True), "page-users")
        css = Path(app_module.ROOT).joinpath("static", "css", "users.css").read_text(
            encoding="utf-8"
        )
        self.assertIn("#users-assign-month", css)
        self.assertIn("#users-assign-this-month", css)
        self.assertIn('data-users-view="list"', list_html)


if __name__ == "__main__":
    unittest.main()
