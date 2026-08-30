import json
import tempfile
import unittest
from pathlib import Path

import app as app_module
from tests.support import TEST_USER, make_client, with_user


def seed_payload(closed=False):
    project = {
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
    if closed:
        project["closed"] = True
    return with_user(
        {
            "version": 2,
            "projects": [
                project,
                {
                    "id": "p2",
                    "name": "案件B",
                    "tasks": [],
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


class ProjectCloseTest(unittest.TestCase):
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

    def read_disk(self):
        return json.loads(self.data_path.read_text(encoding="utf-8"))

    def test_list_and_dashboard_include_closed_false(self):
        self.write_payload(seed_payload())
        listed = self.client.get("/api/projects").get_json()["projects"]
        self.assertEqual(listed[0]["closed"], False)
        self.assertEqual(listed[1]["closed"], False)
        self.assertEqual(listed[0]["start"], "")
        self.assertEqual(listed[0]["end"], "")
        dash = self.client.get("/api/dashboard").get_json()["projects"]
        self.assertEqual(dash[0]["closed"], False)
        self.assertIn("tasks", dash[0])
        disk = self.read_disk()
        self.assertNotIn("closed", disk["projects"][0])
        self.assertEqual(disk["version"], 2)

    def test_patch_closed_persists_and_reopen_drops_key(self):
        self.write_payload(seed_payload())
        closed = self.client.patch("/api/projects/p1", json={"closed": True})
        self.assertEqual(closed.status_code, 200)
        self.assertEqual(closed.get_json()["closed"], True)
        self.assertEqual(closed.get_json()["name"], "案件A")
        disk = self.read_disk()
        self.assertEqual(disk["projects"][0]["closed"], True)
        self.assertEqual(disk["version"], 2)
        self.assertEqual(len(disk["projects"][0]["tasks"]), 1)
        self.assertEqual(disk["effort"][0]["id"], "e1")

        listed = self.client.get("/api/projects").get_json()["projects"]
        self.assertTrue(listed[0]["closed"])
        dash = self.client.get("/api/dashboard").get_json()["projects"]
        self.assertTrue(dash[0]["closed"])
        self.assertEqual(len(dash[0]["tasks"]), 1)
        board = self.client.get("/api/effort").get_json()
        self.assertEqual(board["effort"][0]["id"], "e1")
        self.assertTrue(board["projects"][0]["closed"])
        page = self.client.get("/project/p1")
        self.assertEqual(page.status_code, 200)

        reopened = self.client.patch("/api/projects/p1", json={"closed": False})
        self.assertEqual(reopened.status_code, 200)
        self.assertEqual(reopened.get_json()["closed"], False)
        disk = self.read_disk()
        self.assertNotIn("closed", disk["projects"][0])
        self.assertEqual(disk["projects"][0]["name"], "案件A")

    def test_rename_keeps_closed(self):
        self.write_payload(seed_payload(closed=True))
        renamed = self.client.patch("/api/projects/p1", json={"name": "案件A改"})
        self.assertEqual(renamed.status_code, 200)
        self.assertEqual(renamed.get_json()["name"], "案件A改")
        self.assertEqual(renamed.get_json()["closed"], True)
        disk = self.read_disk()
        self.assertEqual(disk["projects"][0]["closed"], True)
        self.assertEqual(disk["projects"][0]["name"], "案件A改")

    def test_reject_non_bool_closed(self):
        self.write_payload(seed_payload())
        for value in ("true", 1, None):
            response = self.client.patch("/api/projects/p1", json={"closed": value})
            self.assertEqual(response.status_code, 400)
            self.assertIn("closed", response.get_json()["error"])
        disk = self.read_disk()
        self.assertNotIn("closed", disk["projects"][0])

    def test_duplicate_does_not_copy_closed(self):
        self.write_payload(seed_payload(closed=True))
        created = self.client.post("/api/projects/p1/duplicate")
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.get_json()["closed"], False)
        disk = self.read_disk()
        copied = next(
            project
            for project in disk["projects"]
            if project["id"] not in ("p1", "p2")
        )
        self.assertNotIn("closed", copied)
        source = next(project for project in disk["projects"] if project["id"] == "p1")
        self.assertEqual(source["closed"], True)

    def test_patch_start_end_and_range_clears_other(self):
        self.write_payload(seed_payload())
        started = self.client.patch("/api/projects/p1", json={"start": "2026-04-01"})
        self.assertEqual(started.status_code, 200)
        self.assertEqual(started.get_json()["start"], "2026-04-01")
        self.assertEqual(started.get_json()["end"], "")
        disk = self.read_disk()
        self.assertEqual(disk["projects"][0]["start"], "2026-04-01")
        self.assertNotIn("end", disk["projects"][0])
        self.assertEqual(disk["version"], 2)

        ended = self.client.patch("/api/projects/p1", json={"end": "2026-09-30"})
        self.assertEqual(ended.get_json()["end"], "2026-09-30")
        self.assertEqual(ended.get_json()["start"], "2026-04-01")

        later_start = self.client.patch("/api/projects/p1", json={"start": "2026-12-01"})
        self.assertEqual(later_start.get_json()["start"], "2026-12-01")
        self.assertEqual(later_start.get_json()["end"], "")
        disk = self.read_disk()
        self.assertEqual(disk["projects"][0]["start"], "2026-12-01")
        self.assertNotIn("end", disk["projects"][0])

        cleared = self.client.patch("/api/projects/p1", json={"start": ""})
        self.assertEqual(cleared.status_code, 200)
        self.assertEqual(cleared.get_json()["start"], "")
        self.assertNotIn("start", self.read_disk()["projects"][0])

        bad = self.client.patch("/api/projects/p1", json={"start": "not-a-date"})
        self.assertEqual(bad.status_code, 400)
        self.assertIn("start", bad.get_json()["error"])

    def test_duplicate_copies_dates_not_closed(self):
        self.write_payload(seed_payload(closed=True))
        self.client.patch("/api/projects/p1", json={"start": "2026-01-01", "end": "2026-06-30"})
        created = self.client.post("/api/projects/p1/duplicate")
        self.assertEqual(created.status_code, 201)
        body = created.get_json()
        self.assertEqual(body["closed"], False)
        self.assertEqual(body["start"], "2026-01-01")
        self.assertEqual(body["end"], "2026-06-30")
        disk = self.read_disk()
        copied = next(
            project
            for project in disk["projects"]
            if project["id"] not in ("p1", "p2")
        )
        self.assertNotIn("closed", copied)
        self.assertEqual(copied["start"], "2026-01-01")
        self.assertEqual(copied["end"], "2026-06-30")

    def test_projects_page_and_workspace_button(self):
        self.write_payload(seed_payload())
        page = self.client.get("/projects")
        self.assertEqual(page.status_code, 200)
        html = page.get_data(as_text=True)
        self.assertIn('id="page-projects"', html)
        self.assertIn(">一覧</h2>", html)
        self.assertIn("プロジェクトを追加", html)
        self.assertIn('id="projects-filter"', html)
        self.assertIn('id="projects-pager"', html)
        self.assertIn('id="projects-tbody"', html)
        self.assertIn("開始日", html)
        self.assertIn("終了日", html)
        self.assertIn('data-sort="id"', html)
        self.assertNotIn('id="project-list-modal"', html)
        workspace = self.client.get("/project/p1").get_data(as_text=True)
        self.assertIn('id="project-list-btn"', workspace)
        self.assertIn(">一覧</button>", workspace)
        self.assertNotIn('id="project-list-modal"', workspace)
        self.assertIn("名前を変更", workspace)
        dash = self.client.get("/").get_data(as_text=True)
        self.assertNotIn(">終了</button>", dash)
        self.assertNotIn(">再開</button>", dash)
        js = self.client.get("/static/js/project-list.js").get_data(as_text=True)
        self.assertIn("PROJECT_LIST_PAGE_SIZE = 10", js)
        self.assertIn("makeDateEditable", js)
        self.assertIn("tbl-cell-editable", js)
        self.assertIn("クリックして編集", js)
        self.assertIn("tbl-cell-editable", self.client.get("/static/css/projects.css").get_data(as_text=True))
        mock = self.client.get("/static/project-list-mock.html")
        self.assertEqual(mock.status_code, 200)
        body = mock.get_data(as_text=True)
        self.assertIn("案件一覧モック", body)
        self.assertIn("PAGE_SIZE = 10", body)
        self.assertIn("makeDateEditable", body)
        self.assertNotIn("<dialog", body)
        self.assertNotIn("data-state=", body)
        self.assertNotIn("data-filter=", body)
