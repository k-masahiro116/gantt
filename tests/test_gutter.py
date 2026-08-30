import json
import tempfile
import unittest
from pathlib import Path

import app as app_module
from tests.support import TEST_USER, make_client, with_user


def seed_payload():
    return with_user(
        {
            "version": 2,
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
                        },
                        {
                            "id": "t2",
                            "name": "実装",
                            "start": "2026-08-10",
                            "end": "2026-08-14",
                            "progress": 0,
                            "dependencies": "",
                            "row_type": "task",
                        },
                    ],
                    "days_off": [],
                }
            ],
            "effort": [],
            "effort_pins": [],
            "effort_routines": [],
        }
    )


class GutterInsertTest(unittest.TestCase):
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

    def task_names(self):
        return [
            task["name"]
            for task in self.client.get("/api/tasks?project_id=p1").get_json()["tasks"]
        ]

    def test_insert_task_at_index(self):
        created = self.client.post(
            "/api/tasks",
            json={
                "project_id": "p1",
                "name": "先頭",
                "start": "2026-08-01",
                "end": "2026-08-02",
                "progress": 0,
                "index": 0,
            },
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(self.task_names(), ["先頭", "設計", "実装"])

    def test_insert_spacer_at_index(self):
        created = self.client.post(
            "/api/tasks",
            json={
                "project_id": "p1",
                "row_type": "spacer",
                "index": 1,
            },
        )
        self.assertEqual(created.status_code, 201)
        tasks = self.client.get("/api/tasks?project_id=p1").get_json()["tasks"]
        self.assertEqual(tasks[1]["row_type"], "spacer")
        self.assertEqual(tasks[0]["id"], "t1")
        self.assertEqual(tasks[2]["id"], "t2")

    def test_workspace_has_gutter_insert_menu(self):
        response = self.client.get("/project/p1")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertIn('id="gutter-insert-menu"', html)
        self.assertIn('data-insert-kind="spacer"', html)
        self.assertIn('data-insert-kind="task"', html)
        self.assertIn("空行", html)
        self.assertIn(">タスク<", html)


if __name__ == "__main__":
    unittest.main()
