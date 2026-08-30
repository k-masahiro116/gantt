import json
import tempfile
import unittest
from pathlib import Path

import app as app_module
from tests.support import make_client, with_user
from tests.test_chrome import page_chunk, tab_current


class ProjectHoursMockTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.data_path = root / "tasks.json"
        app_module.DATA_PATH = self.data_path
        app_module.EXAMPLE_PATH = root / "missing.json"
        app_module.BACKUP_DIR = root / "backups"
        self.data_path.write_text(
            json.dumps(
                with_user(
                    {
                        "projects": [
                            {
                                "id": "p1",
                                "name": "案件A",
                                "tasks": [],
                                "days_off": [],
                            }
                        ],
                        "effort": [],
                    }
                ),
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        self.client = make_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_mock_is_static_not_on_workspace(self):
        mock = self.client.get("/static/project-hours-mock.html")
        self.assertEqual(mock.status_code, 200)
        body = mock.get_data(as_text=True)
        self.assertIn("案件の工数モック", body)
        self.assertIn(">工数</button>", body)
        self.assertIn("matrix-scroll", body)
        self.assertIn("#e8f1fd", body)
        self.assertIn("#ecfdf5", body)
        page = page_chunk(self.client.get("/project/p1").get_data(as_text=True), "page-gantt")
        self.assertNotIn("案件の工数モック", page)


class ProjectHoursPageTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.data_path = root / "tasks.json"
        app_module.DATA_PATH = self.data_path
        app_module.EXAMPLE_PATH = root / "missing.json"
        app_module.BACKUP_DIR = root / "backups"
        self.data_path.write_text(
            json.dumps(
                with_user(
                    {
                        "version": 2,
                        "projects": [
                            {
                                "id": "p1",
                                "name": "案件A",
                                "start": "2026-01-01",
                                "end": "2027-12-31",
                                "tasks": [
                                    {
                                        "id": "t1",
                                        "name": "実装",
                                        "start": "2026-08-03",
                                        "end": "2026-08-10",
                                        "progress": 40,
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
                                "user_id": "u1",
                                "hours": 6,
                            }
                        ],
                        "effort_user_plans": [
                            {
                                "project_id": "p1",
                                "user_id": "u1",
                                "month": "2026-08",
                                "hours": 32,
                            }
                        ],
                    }
                ),
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        self.client = make_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_workspace_has_effort_view(self):
        page = page_chunk(self.client.get("/project/p1").get_data(as_text=True), "page-gantt")
        self.assertIn(">ガント</button>", page)
        self.assertIn(">カレンダー</button>", page)
        self.assertIn(">タスク</button>", page)
        self.assertIn(">工数</button>", page)
        self.assertIn('data-workspace-view="effort"', page)
        self.assertIn('id="project-hours-board"', page)
        self.assertIn('id="project-hours-table"', page)
        self.assertIn("割り当てられた人がいません。", page)
        self.assertIn("計画はクリックしてその場で直します", page)
        self.assertNotIn("案件の工数モック", page)
        self.assertNotIn("month-prev", page)
        self.assertTrue(tab_current(page, "gantt"))
        self.assertFalse(tab_current(page, "effort"))

    def test_effort_route_is_same_workspace(self):
        response = self.client.get("/project/p1/effort")
        self.assertEqual(response.status_code, 200)
        page = page_chunk(response.get_data(as_text=True), "page-gantt")
        self.assertIn(">工数</button>", page)
        self.assertIn('id="project-hours-board"', page)
        self.assertIn('aria-label="タイムライン"', page)
        self.assertIn('id="person-alloc-toggle"', page)
        self.assertTrue(tab_current(page, "gantt"))
        self.assertFalse(tab_current(page, "effort"))
        self.assertNotIn("案件計画", page)

    def test_guest_is_sent_to_gate(self):
        guest = make_client(user_id=None)
        response = guest.get("/project/p1/effort", follow_redirects=False)
        self.assertEqual(response.status_code, 302)
        self.assertIn("/login", response.headers.get("Location", ""))

    def test_js_uses_existing_plans_api(self):
        root = Path(app_module.ROOT)
        js = root.joinpath("static", "js", "project-hours.js").read_text(encoding="utf-8")
        router = root.joinpath("static", "js", "router.js").read_text(encoding="utf-8")
        workspace = root.joinpath("static", "js", "workspace.js").read_text(encoding="utf-8")
        css = root.joinpath("static", "css", "project-hours.css").read_text(encoding="utf-8")
        hide = root.joinpath("static", "css", "workspace.css").read_text(encoding="utf-8")
        self.assertIn('view: "effort"', router)
        self.assertIn('base + "/effort"', router)
        self.assertIn("renderProjectHours", workspace)
        self.assertIn("/api/effort-user-plans", js)
        self.assertIn("makeProjectHoursEditable", js)
        self.assertIn("tbl-cell-editable", js)
        self.assertIn("committed", js)
        self.assertIn("Escape", js)
        self.assertIn("parseProjectPlanHours", js)
        self.assertIn("projectHoursYears", js)
        self.assertIn("projectHoursIsAssigned", js)
        self.assertIn("project_assignments", js)
        self.assertIn("#e8f1fd", css)
        self.assertIn("#ecfdf5", css)
        self.assertIn("min-height: 1.25em", css)
        self.assertNotIn("min-height: 40px", css)
        self.assertIn("td.tbl-cell-editable.is-editing {\n  padding: 6px 8px;", css)
        self.assertIn('[data-workspace-view="effort"] #person-alloc-toggle', hide)
        self.assertIn('[data-workspace-view="effort"] #gantt-mode-controls', hide)
        self.assertIn('[data-workspace-view="effort"] #scroll-today-btn', hide)


if __name__ == "__main__":
    unittest.main()
