import json
import tempfile
import unittest
from pathlib import Path

import app as app_module


def seed_payload():
    return {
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
                "days_off": [
                    {
                        "id": "leave-1",
                        "kind": "leave",
                        "name": "夏季休暇",
                        "start": "2026-08-14",
                        "end": "2026-08-14",
                    }
                ],
            }
        ],
        "effort": [
            {
                "id": "bad-holiday",
                "date": "2026-08-11",
                "task_id": "t1",
                "planned": 2,
                "hours": 2,
                "note": "",
            },
            {
                "id": "keep-weekday",
                "date": "2026-08-03",
                "task_id": "t1",
                "planned": 4,
                "hours": 3,
                "note": "",
            },
        ],
        "effort_pins": [],
    }


class EffortApiTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        app_module.DATA_PATH = root / "tasks.json"
        app_module.EXAMPLE_PATH = root / "missing.json"
        app_module.BACKUP_DIR = root / "backups"
        app_module.DATA_PATH.write_text(
            json.dumps(seed_payload(), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        self.client = app_module.app.test_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_get_effort_page(self):
        response = self.client.get("/effort")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertIn("定型（案件に出さない）", html)
        self.assertIn("工数にだけ残します。", html)

    def test_load_drops_holiday_row(self):
        response = self.client.get("/api/effort")
        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        ids = [row["id"] for row in body["effort"]]
        self.assertIn("keep-weekday", ids)
        self.assertNotIn("bad-holiday", ids)
        self.assertEqual(body["holidays"]["2026-08-11"], "山の日")

    def test_post_weekday_upserts(self):
        response = self.client.post(
            "/api/effort",
            json={"date": "2026-08-04", "task_id": "t1", "hours": 2, "note": "作業"},
        )
        self.assertEqual(response.status_code, 201)
        body = response.get_json()
        self.assertEqual(body["hours"], 2)
        self.assertEqual(body["planned"], None)

    def test_post_zero_hours(self):
        response = self.client.post(
            "/api/effort",
            json={"date": "2026-08-04", "task_id": "t1", "hours": 0},
        )
        self.assertEqual(response.status_code, 201)
        body = response.get_json()
        self.assertEqual(body["hours"], 0)

    def test_reject_negative_hours(self):
        response = self.client.post(
            "/api/effort",
            json={"date": "2026-08-04", "task_id": "t1", "hours": -0.5},
        )
        self.assertEqual(response.status_code, 400)

    def test_reject_weekend_holiday_and_leave(self):
        saturday = self.client.post(
            "/api/effort",
            json={"date": "2026-08-22", "task_id": "t1", "hours": 1},
        )
        holiday = self.client.post(
            "/api/effort",
            json={"date": "2026-08-11", "task_id": "t1", "hours": 1},
        )
        leave = self.client.post(
            "/api/effort",
            json={"date": "2026-08-14", "task_id": "t1", "hours": 1},
        )
        self.assertEqual(saturday.status_code, 400)
        self.assertEqual(holiday.status_code, 400)
        self.assertEqual(leave.status_code, 400)

    def test_dialog_delete_keeps_planned(self):
        response = self.client.patch(
            "/api/effort/keep-weekday",
            json={"hours": None, "note": ""},
        )
        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertEqual(body["planned"], 4)
        self.assertIsNone(body["hours"])
        self.assertEqual(body["note"], "")

    def test_delete_task_removes_effort(self):
        response = self.client.delete("/api/tasks/t1")
        self.assertEqual(response.status_code, 204)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort"], [])

    def test_pin_and_unpin(self):
        created = self.client.post(
            "/api/effort-pins",
            json={"month": "2026-08", "task_id": "t1"},
        )
        self.assertEqual(created.status_code, 201)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_pins"], [{"month": "2026-08", "task_id": "t1"}])
        deleted = self.client.delete(
            "/api/effort-pins",
            json={"month": "2026-08", "task_id": "t1"},
        )
        self.assertEqual(deleted.status_code, 204)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_pins"], [])

    def test_effort_routines_create_pin_and_hours(self):
        created = self.client.post("/api/effort-routines", json={"name": "定例"})
        self.assertEqual(created.status_code, 201)
        routine = created.get_json()
        self.assertEqual(routine["name"], "定例")
        self.assertTrue(routine["id"])

        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_routines"], [routine])
        project_task_ids = [
            task["id"]
            for project in board["projects"]
            for task in project["tasks"]
        ]
        self.assertNotIn(routine["id"], project_task_ids)

        pinned = self.client.post(
            "/api/effort-pins",
            json={"month": "2026-08", "task_id": routine["id"]},
        )
        self.assertEqual(pinned.status_code, 201)
        hours = self.client.post(
            "/api/effort",
            json={"date": "2026-08-04", "task_id": routine["id"], "hours": 1.5},
        )
        self.assertEqual(hours.status_code, 201)
        self.assertEqual(hours.get_json()["hours"], 1.5)

        dashboard = self.client.get("/api/dashboard").get_json()
        dash_ids = [
            task["id"]
            for project in dashboard["projects"]
            for task in project["tasks"]
        ]
        self.assertNotIn(routine["id"], dash_ids)
        projects = self.client.get("/api/projects").get_json()["projects"]
        self.assertEqual(projects[0]["task_count"], 1)
        tasks = self.client.get("/api/tasks?project_id=p1").get_json()["tasks"]
        self.assertEqual([task["id"] for task in tasks], ["t1"])

    def test_effort_routine_rejects_empty_name(self):
        response = self.client.post("/api/effort-routines", json={"name": "  "})
        self.assertEqual(response.status_code, 400)

    def test_effort_routine_survives_project_delete(self):
        routine = self.client.post("/api/effort-routines", json={"name": "事務"}).get_json()
        self.client.post(
            "/api/effort-pins",
            json={"month": "2026-08", "task_id": routine["id"]},
        )
        self.client.post(
            "/api/effort",
            json={"date": "2026-08-04", "task_id": routine["id"], "hours": 2},
        )
        deleted = self.client.delete("/api/projects/p1")
        self.assertEqual(deleted.status_code, 204)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_routines"], [routine])
        self.assertEqual(board["effort_pins"], [{"month": "2026-08", "task_id": routine["id"]}])
        self.assertEqual(len(board["effort"]), 1)
        self.assertEqual(board["effort"][0]["task_id"], routine["id"])
        self.assertEqual(board["projects"], [])

    def test_effort_routine_without_projects(self):
        self.client.delete("/api/projects/p1")
        created = self.client.post("/api/effort-routines", json={"name": "日報"})
        self.assertEqual(created.status_code, 201)
        routine = created.get_json()
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["projects"], [])
        self.assertEqual(board["effort_routines"], [routine])


if __name__ == "__main__":
    unittest.main()
