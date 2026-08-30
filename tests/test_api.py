import json
import tempfile
import unittest
from pathlib import Path

import app as app_module
from tests.support import TEST_USER, make_client, with_user


def two_project_payload():
    return with_user(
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
                },
                {
                    "id": "p2",
                    "name": "案件B",
                    "tasks": [
                        {
                            "id": "t2",
                            "name": "実装",
                            "start": "2026-08-10",
                            "end": "2026-08-14",
                            "progress": 0,
                            "dependencies": "",
                            "row_type": "task",
                        }
                    ],
                    "days_off": [],
                },
            ],
            "effort": [
                {
                    "id": "e1",
                    "date": "2026-08-03",
                    "task_id": "t1",
                    "user_id": TEST_USER["id"],
                    "planned": 2,
                    "hours": 2,
                    "note": "",
                }
            ],
            "effort_pins": [],
            "effort_routines": [],
        }
    )


class ApiContractTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.data_path = root / "tasks.json"
        app_module.DATA_PATH = self.data_path
        app_module.EXAMPLE_PATH = root / "missing.json"
        app_module.BACKUP_DIR = root / "backups"
        self.client = make_client()

    def tearDown(self):
        self.tmp.cleanup()

    def write_payload(self, payload):
        self.data_path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    def read_disk_payload(self):
        return json.loads(self.data_path.read_text(encoding="utf-8"))

    def test_project_crud_and_effort_cleanup(self):
        self.write_payload(two_project_payload())
        renamed = self.client.patch("/api/projects/p1", json={"name": "案件A改"})
        self.assertEqual(renamed.status_code, 200)
        self.assertEqual(renamed.get_json()["name"], "案件A改")

        created = self.client.post("/api/projects", json={"name": "案件C", "id": "p3"})
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.get_json()["id"], "p3")

        deleted = self.client.delete("/api/projects/p1")
        self.assertEqual(deleted.status_code, 204)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort"], [])
        projects = self.client.get("/api/projects").get_json()["projects"]
        self.assertEqual({project["id"] for project in projects}, {"p2", "p3"})

    def test_reject_cross_project_dependency(self):
        self.write_payload(two_project_payload())
        response = self.client.patch(
            "/api/tasks/t2",
            json={"dependencies": "t1"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("依存先", response.get_json()["error"])

    def test_reject_circular_dependency(self):
        self.write_payload(
            {
                "version": 1,
                "projects": [
                    {
                        "id": "p1",
                        "name": "案件A",
                        "tasks": [
                            {
                                "id": "a",
                                "name": "A",
                                "start": "2026-08-03",
                                "end": "2026-08-07",
                                "progress": 0,
                                "dependencies": "",
                                "row_type": "task",
                            },
                            {
                                "id": "b",
                                "name": "B",
                                "start": "2026-08-08",
                                "end": "2026-08-09",
                                "progress": 0,
                                "dependencies": "a",
                                "row_type": "task",
                            },
                        ],
                        "days_off": [],
                    }
                ],
                "effort": [],
                "effort_pins": [],
                "effort_routines": [],
                "users": [dict(TEST_USER)],
            }
        )
        response = self.client.patch("/api/tasks/a", json={"dependencies": "b"})
        self.assertEqual(response.status_code, 400)
        self.assertIn("循環", response.get_json()["error"])

    def test_legacy_tasks_format_migrates(self):
        self.write_payload(
            {
                "users": [dict(TEST_USER)],
                "tasks": [
                    {
                        "id": "legacy-task",
                        "name": "旧形式",
                        "start": "2026-08-03",
                        "end": "2026-08-07",
                        "progress": 0,
                        "dependencies": "",
                        "row_type": "task",
                    }
                ]
            }
        )
        projects = self.client.get("/api/projects").get_json()["projects"]
        self.assertEqual(len(projects), 1)
        self.assertEqual(projects[0]["id"], "site-launch")
        self.assertEqual(projects[0]["name"], "サイト公開プロジェクト")
        tasks = self.client.get("/api/tasks?project_id=site-launch").get_json()["tasks"]
        self.assertEqual(tasks[0]["id"], "legacy-task")

    def test_version_missing_is_saved_on_write(self):
        payload = two_project_payload()
        del payload["version"]
        self.write_payload(payload)
        response = self.client.patch("/api/projects/p1", json={"name": "保存で版付与"})
        self.assertEqual(response.status_code, 200)
        disk = self.read_disk_payload()
        self.assertEqual(disk["version"], 2)
        self.assertEqual(disk["projects"][0]["name"], "保存で版付与")

    def test_reject_newer_version_without_overwrite(self):
        self.write_payload({"version": 3, "projects": [], "effort": [], "effort_pins": [], "effort_routines": []})
        response = self.client.get("/api/projects")
        self.assertEqual(response.status_code, 500)
        self.assertIn("新しい版", response.get_json()["error"])
        disk = self.read_disk_payload()
        self.assertEqual(disk["version"], 3)
        self.assertEqual(disk["projects"], [])

    def test_reject_invalid_version(self):
        self.write_payload({"version": 0, "projects": []})
        response = self.client.get("/api/projects")
        self.assertEqual(response.status_code, 500)
        self.assertIn("version", response.get_json()["error"])

    def test_date_roundtrip(self):
        self.write_payload(two_project_payload())
        patched = self.client.patch(
            "/api/tasks/t1",
            json={"start": "2026-08-03", "end": "2026-08-07"},
        )
        self.assertEqual(patched.status_code, 200)
        body = patched.get_json()
        self.assertEqual(body["start"], "2026-08-03")
        self.assertEqual(body["end"], "2026-08-07")

        bad = self.client.patch(
            "/api/tasks/t1",
            json={"start": "2026/08/03", "end": "2026-08-07"},
        )
        self.assertEqual(bad.status_code, 400)

    def test_index_uses_local_frappe_vendor(self):
        self.write_payload(two_project_payload())
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertIn("/static/vendor/frappe-gantt/frappe-gantt.css", html)
        self.assertIn("/static/vendor/frappe-gantt/frappe-gantt.umd.js", html)
        self.assertNotIn("cdn.jsdelivr.net/npm/frappe-gantt", html)
        self.assertIn("ログアウト", html)
        self.assertIn("ユーザー", html)
        self.assertIn("Alice", html)


if __name__ == "__main__":
    unittest.main()
