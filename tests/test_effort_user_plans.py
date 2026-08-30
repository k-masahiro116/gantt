import json
import tempfile
import unittest
from pathlib import Path

import app as app_module
from tests.support import TEST_USER, make_client, with_user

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
                }
            ],
            "effort": [
                {
                    "id": "keep-weekday",
                    "date": "2026-08-03",
                    "task_id": "t1",
                    "user_id": TEST_USER["id"],
                    "planned": 4,
                    "hours": 3,
                    "note": "",
                }
            ],
            "effort_pins": [],
        }
    )
    body["users"].extend([dict(BOB), dict(CAROL)])
    return body


class EffortUserPlansTest(unittest.TestCase):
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
        self.assertEqual(guest.get("/api/effort").status_code, 401)
        response = guest.post(
            "/api/effort-user-plans",
            json={
                "project_id": "p1",
                "user_id": TEST_USER["id"],
                "month": "2026-08",
                "hours": 8,
            },
        )
        self.assertEqual(response.status_code, 401)

    def test_get_includes_empty_user_plans(self):
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_user_plans"], [])
        self.assertEqual(board["project_assignments"], [])

    def test_upsert_zero_and_clear(self):
        created = self.client.post(
            "/api/effort-user-plans",
            json={
                "project_id": "p1",
                "user_id": BOB["id"],
                "month": "2026-08",
                "hours": 40,
            },
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(
            created.get_json(),
            {
                "project_id": "p1",
                "user_id": "u2",
                "month": "2026-08",
                "hours": 40,
            },
        )
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(
            board["effort_user_plans"],
            [
                {
                    "project_id": "p1",
                    "user_id": "u2",
                    "month": "2026-08",
                    "hours": 40,
                }
            ],
        )

        zero = self.client.post(
            "/api/effort-user-plans",
            json={
                "project_id": "p1",
                "user_id": BOB["id"],
                "month": "2026-08",
                "hours": 0,
            },
        )
        self.assertEqual(zero.status_code, 201)
        self.assertEqual(zero.get_json()["hours"], 0)

        quarter = self.client.post(
            "/api/effort-user-plans",
            json={
                "project_id": "p1",
                "user_id": BOB["id"],
                "month": "2026-08",
                "hours": 12.25,
            },
        )
        self.assertEqual(quarter.status_code, 201)
        self.assertEqual(quarter.get_json()["hours"], 12.25)

        cleared = self.client.post(
            "/api/effort-user-plans",
            json={
                "project_id": "p1",
                "user_id": BOB["id"],
                "month": "2026-08",
                "hours": None,
            },
        )
        self.assertEqual(cleared.status_code, 200)
        self.assertEqual(cleared.get_json()["deleted"], True)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_user_plans"], [])

    def test_unknown_user_is_404(self):
        response = self.client.post(
            "/api/effort-user-plans",
            json={
                "project_id": "p1",
                "user_id": "missing",
                "month": "2026-08",
                "hours": 8,
            },
        )
        self.assertEqual(response.status_code, 404)

    def test_unknown_project_is_404(self):
        response = self.client.post(
            "/api/effort-user-plans",
            json={
                "project_id": "missing",
                "user_id": TEST_USER["id"],
                "month": "2026-08",
                "hours": 8,
            },
        )
        self.assertEqual(response.status_code, 404)

    def test_routine_project_is_rejected(self):
        response = self.client.post(
            "/api/effort-user-plans",
            json={
                "project_id": "__routine__",
                "user_id": TEST_USER["id"],
                "month": "2026-08",
                "hours": 8,
            },
        )
        self.assertEqual(response.status_code, 404)

    def test_stopped_user_is_400_and_row_remains(self):
        payload = seed_payload()
        payload["effort_user_plans"] = [
            {
                "project_id": "p1",
                "user_id": CAROL["id"],
                "month": "2026-08",
                "hours": 16,
            }
        ]
        self.data_path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(
            board["effort_user_plans"],
            [
                {
                    "project_id": "p1",
                    "user_id": "u3",
                    "month": "2026-08",
                    "hours": 16,
                }
            ],
        )
        response = self.client.post(
            "/api/effort-user-plans",
            json={
                "project_id": "p1",
                "user_id": CAROL["id"],
                "month": "2026-08",
                "hours": 20,
            },
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"], "停止中の人には割り当てられません。")
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_user_plans"][0]["hours"], 16)

    def test_project_delete_drops_user_plans(self):
        self.client.post(
            "/api/effort-user-plans",
            json={
                "project_id": "p1",
                "user_id": BOB["id"],
                "month": "2026-08",
                "hours": 8,
            },
        )
        deleted = self.client.delete("/api/projects/p1")
        self.assertEqual(deleted.status_code, 204)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort_user_plans"], [])
        self.assertEqual(board["projects"], [])

    def test_workspace_has_person_alloc_toggle(self):
        response = self.client.get("/project/p1")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertIn("人別割当", html)
        self.assertIn('id="person-alloc-toggle"', html)
        self.assertIn('aria-label="人別割当"', html)
        self.assertIn("<circle cx=\"8\" cy=\"5\"", html)
        self.assertIn('data-person-alloc="closed"', html)
        self.assertIn('id="person-alloc-pane"', html)
        self.assertIn("この月に割り当てられた人がいません。", html)
        js = Path(app_module.ROOT).joinpath("static", "js", "person-alloc.js").read_text(
            encoding="utf-8"
        )
        self.assertIn("personAllocIsAssigned", js)
        self.assertIn("project_assignments", js)

    def test_effort_board_includes_project_assignments(self):
        payload = seed_payload()
        payload["project_assignments"] = [
            {"project_id": "p1", "user_id": BOB["id"], "month": "2026-08"}
        ]
        self.data_path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(
            board["project_assignments"],
            [{"project_id": "p1", "user_id": "u2", "month": "2026-08"}],
        )


if __name__ == "__main__":
    unittest.main()
