import json
import re
import tempfile
import unittest
from pathlib import Path

import app as app_module
from tests.support import make_client, with_user


NAV_LABELS = ("ダッシュボード", "プロジェクト管理", "工数管理", "ユーザー")


def seed_payload():
    body = with_user(
        {
            "version": 2,
            "projects": [
                {
                    "id": "p1",
                    "name": "案件A",
                    "tasks": [],
                    "days_off": [],
                }
            ],
            "effort": [],
            "effort_pins": [],
            "effort_routines": [],
        }
    )
    body["users"].append(
        {
            "id": "u2",
            "login": "bob",
            "name": "Bob",
            "active": True,
        }
    )
    return body


def page_chunk(html, page_id):
    marker = 'id="' + page_id + '"'
    start = html.find(marker)
    if start < 0:
        return ""
    next_main = html.find("<main ", start + len(marker))
    if next_main < 0:
        next_main = html.find("<dialog", start + len(marker))
    return html[start:next_main if next_main > 0 else None]


def tab_current(chunk, page):
    match = re.search(
        r'data-nav-page="' + re.escape(page) + r'"([^>]*)>',
        chunk,
    )
    return bool(match and "aria-current=" in match.group(1))


class ChromeNavTest(unittest.TestCase):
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

    def assert_shared_nav(self, html):
        self.assertIn('aria-label="画面"', html)
        self.assertIn('class="app-nav-tabs"', html)
        for label in NAV_LABELS:
            self.assertIn(">" + label + "<", html)
        for page in ("dashboard", "gantt", "effort", "users"):
            self.assertIn('data-nav-page="' + page + '"', html)
        self.assertNotIn('aria-label="パンくず"', html)
        self.assertNotIn("class=\"breadcrumb\"", html)
        self.assertNotIn("breadcrumb-path", html)

    def test_dashboard_header_is_tabs_not_breadcrumb(self):
        html = self.client.get("/").get_data(as_text=True)
        self.assert_shared_nav(html)
        dash = page_chunk(html, "page-dashboard")
        self.assertTrue(tab_current(dash, "dashboard"))
        self.assertFalse(tab_current(dash, "gantt"))
        actions = dash[dash.find("app-bar-actions") : dash.find("</nav>")]
        self.assertNotIn("工数管理", actions)
        self.assertNotIn("ユーザー", actions)
        self.assertIn("/project/p1", dash)
        self.assertIn("ログアウト", dash)

    def test_project_page_marks_gantt_current(self):
        html = self.client.get("/project/p1").get_data(as_text=True)
        self.assert_shared_nav(html)
        gantt = page_chunk(html, "page-gantt")
        self.assertTrue(tab_current(gantt, "gantt"))
        self.assertFalse(tab_current(gantt, "dashboard"))
        calendar = self.client.get("/project/p1/calendar").get_data(as_text=True)
        self.assertTrue(tab_current(page_chunk(calendar, "page-gantt"), "gantt"))
        effort = self.client.get("/project/p1/effort").get_data(as_text=True)
        self.assertTrue(tab_current(page_chunk(effort, "page-gantt"), "gantt"))
        self.assertFalse(tab_current(page_chunk(effort, "page-gantt"), "effort"))

    def test_projects_page_marks_gantt_current(self):
        html = self.client.get("/projects").get_data(as_text=True)
        self.assert_shared_nav(html)
        projects = page_chunk(html, "page-projects")
        self.assertTrue(tab_current(projects, "gantt"))
        self.assertFalse(tab_current(projects, "dashboard"))
        self.assertIn(">一覧</h2>", projects)
        self.assertIn("プロジェクトを追加", projects)
        self.assertNotIn("人別割当", projects)
        self.assertNotIn("timeline-toggle", projects)
        self.assertIn("ログアウト", projects)

    def test_effort_and_users_mark_current(self):
        effort = self.client.get("/effort").get_data(as_text=True)
        self.assertTrue(tab_current(page_chunk(effort, "page-effort"), "effort"))
        other = self.client.get("/effort/u2").get_data(as_text=True)
        self.assertTrue(tab_current(page_chunk(other, "page-effort"), "effort"))
        users = self.client.get("/users").get_data(as_text=True)
        self.assertTrue(tab_current(page_chunk(users, "page-users"), "users"))
        assigned = self.client.get("/users/assignments").get_data(as_text=True)
        users_assign = page_chunk(assigned, "page-users")
        self.assertTrue(tab_current(users_assign, "users"))
        self.assertIn(">一覧</button>", users_assign)
        self.assertIn("プロジェクト割当", users_assign)
        self.assertNotIn("人別割当", users_assign)
        self.assertNotIn("timeline-toggle", users_assign)

    def test_no_projects_disables_gantt_tab(self):
        self.data_path.write_text(
            json.dumps(with_user({"projects": [], "effort": []}), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        html = self.client.get("/").get_data(as_text=True)
        dash = page_chunk(html, "page-dashboard")
        match = re.search(r'data-nav-page="gantt"([^>]*)>', dash)
        self.assertIsNotNone(match)
        self.assertIn("aria-disabled", match.group(1))


if __name__ == "__main__":
    unittest.main()
