import json
import tempfile
import unittest
from pathlib import Path

import app as app_module
from tests.support import TEST_USER, make_client, with_user


def seed_payload():
    return with_user(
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
                    "user_id": TEST_USER["id"],
                    "planned": 2,
                    "hours": 2,
                    "note": "",
                },
                {
                    "id": "keep-weekday",
                    "date": "2026-08-03",
                    "task_id": "t1",
                    "user_id": TEST_USER["id"],
                    "planned": 4,
                    "hours": 3,
                    "note": "",
                },
            ],
            "effort_pins": [],
        }
    )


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
        self.client = make_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_get_effort_page(self):
        response = self.client.get("/effort")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertIn("定型（案件に出さない）", html)
        self.assertIn("工数にだけ残します。", html)
        self.assertIn('<span id="effort-assigned-heading" class="visually-hidden">', html)
        self.assertIn('<span id="effort-tasks-heading" class="visually-hidden">', html)
        self.assertIn('<span id="effort-task-groups-heading" class="visually-hidden">', html)
        self.assertIn('<span id="effort-user-plan-heading" class="visually-hidden">', html)
        self.assertNotIn("<h2 id=\"effort-assigned-heading\"", html)
        self.assertNotIn("<h2 id=\"effort-tasks-heading\"", html)
        self.assertNotIn("<h3 id=\"effort-task-groups-heading\"", html)
        self.assertNotIn("<h3 id=\"effort-user-plan-heading\"", html)
        self.assertIn("人別割当", html)
        self.assertIn("タスクの内訳", html)
        self.assertIn('id="effort-project-plans"', html)
        self.assertNotIn('id="effort-assigned-list"', html)
        assigned_at = html.find('id="effort-assigned-heading"')
        tasks_at = html.find('id="effort-tasks-heading"')
        groups_at = html.find('id="effort-task-groups-heading"')
        plans_at = html.find('id="effort-user-plan-heading"')
        self.assertGreater(tasks_at, assigned_at)
        self.assertGreater(plans_at, groups_at)
        self.assertIn("effort-tasks-split", html)
        css = Path(app_module.ROOT).joinpath("static", "css", "effort.css").read_text(encoding="utf-8")
        self.assertIn(".effort-tasks-split", css)
        self.assertIn(".effort-page .visually-hidden", css)
        self.assertIn(".effort-page .effort-panel > h2", css)
        self.assertIn("minmax(0, 1.6fr) minmax(280px, 0.9fr)", css)
        self.assertIn('id="effort-user-select"', html)
        self.assertIn("ログアウト", html)
        js = Path(app_module.ROOT).joinpath("static", "js", "effort.js").read_text(encoding="utf-8")
        self.assertIn("effortPinUserId", js)
        self.assertIn("pin.user_id", js)
        self.assertIn("割り当てた案件はありません。", js)
        self.assertIn("effortAssignedCountForProject(project.id", js)
        self.assertIn("effortSubjectAssignedToProject", js)
        self.assertIn("project_assignments", js)
        self.assertIn("effort-task-groups-heading", js)
        self.assertIn("/api/effort-routines/", js)
        self.assertIn("クリックして名前を直す", js)
        self.assertIn("data-routine-id", js)
        self.assertIn('method: "PATCH"', js)
        self.assertNotIn("編集ボタン", html)

    def test_get_effort_user_page(self):
        response = self.client.get("/effort/" + TEST_USER["id"])
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertIn("人別割当", html)
        self.assertIn('id="effort-user-select"', html)

    def test_get_effort_unknown_user_page(self):
        response = self.client.get("/effort/missing-user")
        self.assertEqual(response.status_code, 200)
        self.assertIn('id="effort-user-select"', response.get_data(as_text=True))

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

    def test_post_quarter_hours(self):
        response = self.client.post(
            "/api/effort",
            json={"date": "2026-08-04", "task_id": "t1", "hours": 1.25},
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.get_json()["hours"], 1.25)

    def test_reject_non_quarter_hours(self):
        response = self.client.post(
            "/api/effort",
            json={"date": "2026-08-04", "task_id": "t1", "hours": 1.1},
        )
        self.assertEqual(response.status_code, 400)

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
        self.assertEqual(
            board["effort_pins"],
            [{"month": "2026-08", "task_id": "t1", "user_id": TEST_USER["id"]}],
        )
        deleted = self.client.delete(
            "/api/effort-pins",
            json={"month": "2026-08", "task_id": "t1"},
        )
        self.assertEqual(deleted.status_code, 204)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_pins"], [])

    def test_pins_are_per_user(self):
        other = self.client.post(
            "/api/users",
            json={"login": "bob", "name": "Bob"},
        )
        self.assertEqual(other.status_code, 201)
        other_id = other.get_json()["id"]
        self.client.post(
            "/api/effort-pins",
            json={"month": "2026-08", "task_id": "t1", "user_id": TEST_USER["id"]},
        )
        self.client.post(
            "/api/effort-pins",
            json={"month": "2026-08", "task_id": "t1", "user_id": other_id},
        )
        pins = self.client.get("/api/effort").get_json()["effort_pins"]
        self.assertEqual(len(pins), 2)
        owners = sorted(pin["user_id"] for pin in pins)
        self.assertEqual(owners, sorted([TEST_USER["id"], other_id]))
        deleted = self.client.delete(
            "/api/effort-pins",
            json={"month": "2026-08", "task_id": "t1", "user_id": TEST_USER["id"]},
        )
        self.assertEqual(deleted.status_code, 204)
        left = self.client.get("/api/effort").get_json()["effort_pins"]
        self.assertEqual(left, [{"month": "2026-08", "task_id": "t1", "user_id": other_id}])

    def test_legacy_pin_attaches_to_first_user(self):
        payload = json.loads(app_module.DATA_PATH.read_text(encoding="utf-8"))
        payload["users"].append(
            {"id": "u2", "login": "bob", "name": "Bob", "active": True}
        )
        payload["effort_pins"] = [{"month": "2026-08", "task_id": "t1"}]
        app_module.DATA_PATH.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        pins = self.client.get("/api/effort").get_json()["effort_pins"]
        self.assertEqual(
            pins,
            [{"month": "2026-08", "task_id": "t1", "user_id": TEST_USER["id"]}],
        )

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

    def test_effort_routine_rename(self):
        created = self.client.post("/api/effort-routines", json={"name": "定例"}).get_json()
        self.client.post(
            "/api/effort-pins",
            json={"month": "2026-08", "task_id": created["id"]},
        )
        self.client.post(
            "/api/effort",
            json={"date": "2026-08-04", "task_id": created["id"], "hours": 1.5},
        )
        renamed = self.client.patch(
            "/api/effort-routines/" + created["id"],
            json={"name": " 朝会 ", "id": "other-id"},
        )
        self.assertEqual(renamed.status_code, 200)
        self.assertEqual(renamed.get_json(), {"id": created["id"], "name": "朝会"})
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_routines"], [{"id": created["id"], "name": "朝会"}])
        routine_hours = [row for row in board["effort"] if row["task_id"] == created["id"]]
        self.assertEqual(len(routine_hours), 1)
        self.assertEqual(routine_hours[0]["hours"], 1.5)
        self.assertEqual(
            board["effort_pins"],
            [{"month": "2026-08", "task_id": created["id"], "user_id": TEST_USER["id"]}],
        )
        tasks = self.client.get("/api/tasks?project_id=p1").get_json()["tasks"]
        self.assertEqual(tasks[0]["name"], "設計")

    def test_effort_routine_rename_rejects_empty(self):
        created = self.client.post("/api/effort-routines", json={"name": "事務"}).get_json()
        response = self.client.patch(
            "/api/effort-routines/" + created["id"],
            json={"name": "  "},
        )
        self.assertEqual(response.status_code, 400)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_routines"], [created])

    def test_effort_routine_rename_unknown_id(self):
        response = self.client.patch("/api/effort-routines/missing", json={"name": "朝会"})
        self.assertEqual(response.status_code, 404)

    def test_effort_routine_rename_rejects_too_long(self):
        created = self.client.post("/api/effort-routines", json={"name": "事務"}).get_json()
        response = self.client.patch(
            "/api/effort-routines/" + created["id"],
            json={"name": "あ" * 81},
        )
        self.assertEqual(response.status_code, 400)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_routines"], [created])

    def test_effort_routine_rename_does_not_change_project_task(self):
        response = self.client.patch("/api/effort-routines/t1", json={"name": "改名"})
        self.assertEqual(response.status_code, 404)
        tasks = self.client.get("/api/tasks?project_id=p1").get_json()["tasks"]
        self.assertEqual(tasks[0]["id"], "t1")
        self.assertEqual(tasks[0]["name"], "設計")

    def test_effort_routine_rename_unauthenticated_is_401(self):
        created = self.client.post("/api/effort-routines", json={"name": "定例"}).get_json()
        guest = make_client(user_id=None)
        response = guest.patch(
            "/api/effort-routines/" + created["id"],
            json={"name": "朝会"},
        )
        self.assertEqual(response.status_code, 401)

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
        self.assertEqual(
            board["effort_pins"],
            [{"month": "2026-08", "task_id": routine["id"], "user_id": TEST_USER["id"]}],
        )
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

    def test_project_plan_upsert_and_clear(self):
        created = self.client.post(
            "/api/effort-project-plans",
            json={"project_id": "p1", "month": "2026-08", "hours": 80},
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.get_json(), {
            "project_id": "p1",
            "month": "2026-08",
            "hours": 80,
        })
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(
            board["effort_project_plans"],
            [{"project_id": "p1", "month": "2026-08", "hours": 80}],
        )

        zero = self.client.post(
            "/api/effort-project-plans",
            json={"project_id": "p1", "month": "2026-08", "hours": 0},
        )
        self.assertEqual(zero.status_code, 201)
        self.assertEqual(zero.get_json()["hours"], 0)

        cleared = self.client.post(
            "/api/effort-project-plans",
            json={"project_id": "p1", "month": "2026-08", "hours": None},
        )
        self.assertEqual(cleared.status_code, 200)
        self.assertEqual(cleared.get_json()["deleted"], True)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_project_plans"], [])

    def test_project_plan_rejects_out_of_range(self):
        too_big = self.client.post(
            "/api/effort-project-plans",
            json={"project_id": "p1", "month": "2026-08", "hours": 10000.25},
        )
        self.assertEqual(too_big.status_code, 400)
        unknown = self.client.post(
            "/api/effort-project-plans",
            json={"project_id": "missing", "month": "2026-08", "hours": 8},
        )
        self.assertEqual(unknown.status_code, 404)

    def test_project_plan_routine_survives_project_delete(self):
        self.client.post(
            "/api/effort-project-plans",
            json={"project_id": "p1", "month": "2026-08", "hours": 40},
        )
        self.client.post(
            "/api/effort-project-plans",
            json={"project_id": "__routine__", "month": "2026-08", "hours": 8},
        )
        deleted = self.client.delete("/api/projects/p1")
        self.assertEqual(deleted.status_code, 204)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(
            board["effort_project_plans"],
            [{"project_id": "__routine__", "month": "2026-08", "hours": 8}],
        )

    def test_reject_reserved_project_id(self):
        response = self.client.post(
            "/api/projects",
            json={"name": "予約", "id": "__routine__"},
        )
        self.assertEqual(response.status_code, 400)


if __name__ == "__main__":
    unittest.main()
