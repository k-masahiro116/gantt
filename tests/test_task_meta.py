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
                            "dependencies": "t1",
                            "row_type": "task",
                            "assignee": "佐藤",
                            "color": "teal",
                        },
                    ],
                    "days_off": [
                        {
                            "id": "off1",
                            "kind": "leave",
                            "name": "夏季休暇",
                            "start": "2026-08-13",
                            "end": "2026-08-15",
                        }
                    ],
                }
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


class TaskMetaTest(unittest.TestCase):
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

    def test_patch_assignee_and_color(self):
        response = self.client.patch(
            "/api/tasks/t1",
            json={"assignee": "山田", "color": "purple"},
        )
        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertEqual(body["assignee"], "山田")
        self.assertEqual(body["color"], "purple")
        listed = self.client.get("/api/tasks?project_id=p1").get_json()
        task = next(item for item in listed["tasks"] if item["id"] == "t1")
        self.assertEqual(task["assignee"], "山田")
        self.assertEqual(task["color"], "purple")

    def test_unknown_color_is_rejected(self):
        response = self.client.patch("/api/tasks/t1", json={"color": "red"})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"], "色はこの一覧から選んでください。")

    def test_invalid_color_on_disk_becomes_empty(self):
        payload = json.loads(self.data_path.read_text(encoding="utf-8"))
        payload["projects"][0]["tasks"][0]["color"] = "red"
        self.data_path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        task = next(
            item
            for item in self.client.get("/api/tasks?project_id=p1").get_json()["tasks"]
            if item["id"] == "t1"
        )
        self.assertEqual(task["color"], "")

    def test_duplicate_copies_tasks_not_effort(self):
        created = self.client.post("/api/projects/p1/duplicate")
        self.assertEqual(created.status_code, 201)
        body = created.get_json()
        self.assertNotEqual(body["id"], "p1")
        self.assertEqual(body["name"], "案件A のコピー")
        copied = self.client.get("/api/tasks?project_id=" + body["id"]).get_json()
        names = [task["name"] for task in copied["tasks"] if task.get("row_type") != "spacer"]
        self.assertEqual(names, ["設計", "実装"])
        copied_ids = {task["id"] for task in copied["tasks"]}
        self.assertNotIn("t1", copied_ids)
        impl = next(task for task in copied["tasks"] if task["name"] == "実装")
        design = next(task for task in copied["tasks"] if task["name"] == "設計")
        self.assertEqual(impl["dependencies"], design["id"])
        self.assertEqual(impl["assignee"], "佐藤")
        self.assertEqual(impl["color"], "teal")
        self.assertEqual(len(copied["days_off"]), 1)
        self.assertNotEqual(copied["days_off"][0]["id"], "off1")
        effort = self.client.get("/api/effort").get_json()["effort"]
        self.assertEqual([row["task_id"] for row in effort], ["t1"])

    def test_csv_export(self):
        response = self.client.get("/api/projects/p1/csv")
        self.assertEqual(response.status_code, 200)
        self.assertIn("text/csv", response.content_type)
        raw = response.get_data()
        self.assertTrue(raw.startswith(b"\xef\xbb\xbf"))
        text = raw.decode("utf-8-sig")
        self.assertIn("名前,開始日,終了日,進捗,依存先,担当,色", text)
        self.assertIn("設計", text)
        self.assertIn("佐藤", text)
        self.assertIn("teal", text)
        self.assertNotIn("夏季休暇", text)

    def test_unauthenticated_meta_is_401(self):
        guest = make_client(user_id=None)
        self.assertEqual(guest.post("/api/projects/p1/duplicate").status_code, 401)
        self.assertEqual(guest.get("/api/projects/p1/csv").status_code, 401)

    def test_workspace_has_color_and_duplicate_controls(self):
        response = self.client.get("/project/p1")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertIn('id="duplicate-project-btn"', html)
        self.assertIn("CSVを書き出す", html)
        self.assertIn('id="task-assignee"', html)
        self.assertIn('id="gantt-color-legend"', html)
        self.assertIn('name="task_color"', html)


if __name__ == "__main__":
    unittest.main()
