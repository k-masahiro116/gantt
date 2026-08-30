from __future__ import annotations

import csv
import json
import os
import re
import secrets
import shutil
import threading
import uuid
from datetime import date, datetime
from io import StringIO
from pathlib import Path
from urllib.parse import quote, urlparse

from flask import Flask, Response, jsonify, redirect, render_template, request, session

ROOT = Path(__file__).resolve().parent
DATA_PATH = ROOT / "data" / "tasks.json"
EXAMPLE_PATH = ROOT / "data" / "tasks.example.json"
BACKUP_DIR = ROOT / "data" / "backups"
BACKUP_KEEP = 10
STATIC_DIR = ROOT / "static"

app = Flask(
    __name__,
    static_folder=str(STATIC_DIR),
    static_url_path="/static",
    template_folder=str(STATIC_DIR / "html"),
)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_PATH="/",
    SESSION_COOKIE_SECURE=False,
)
_lock = threading.Lock()


def configure_secret_key() -> None:
    if app.secret_key:
        return
    env_key = os.environ.get("GANTT_SECRET_KEY", "").strip()
    if env_key:
        app.secret_key = env_key
        return
    secret_path = ROOT / "data" / ".flask_secret"
    if secret_path.exists():
        stored = secret_path.read_text(encoding="utf-8").strip()
        if stored:
            app.secret_key = stored
            return
    generated = secrets.token_hex(32)
    secret_path.parent.mkdir(parents=True, exist_ok=True)
    secret_path.write_text(generated + "\n", encoding="utf-8")
    app.secret_key = generated


configure_secret_key()

ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")
MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
DEFAULT_PROJECT_ID = "site-launch"
DEFAULT_PROJECT_NAME = "サイト公開プロジェクト"
SCHEMA_VERSION_MAX = 2
NAME_MAX_LEN = 80
TASK_COLOR_TOKENS = frozenset({"teal", "green", "purple", "slate", "pink"})
TASK_COLOR_ERROR = "色はこの一覧から選んでください。"
COPY_SUFFIX = " のコピー"
LOGIN_RE = re.compile(r"^[a-z0-9_]{3,32}$")
SESSION_USER_KEY = "user_id"
SESSION_CSRF_KEY = "csrf_token"
CSRF_HEADER = "X-CSRFToken"
EFFORT_ROUTINE_PROJECT_ID = "__routine__"
MONTH_PLAN_HOURS_MAX = 10000
NATIONAL_HOLIDAYS = {
    "2025-01-01": "元日",
    "2025-01-13": "成人の日",
    "2025-02-11": "建国記念の日",
    "2025-02-23": "天皇誕生日",
    "2025-02-24": "振替休日",
    "2025-03-20": "春分の日",
    "2025-04-29": "昭和の日",
    "2025-05-03": "憲法記念日",
    "2025-05-04": "みどりの日",
    "2025-05-05": "こどもの日",
    "2025-05-06": "振替休日",
    "2025-07-21": "海の日",
    "2025-08-11": "山の日",
    "2025-09-15": "敬老の日",
    "2025-09-23": "秋分の日",
    "2025-10-13": "スポーツの日",
    "2025-11-03": "文化の日",
    "2025-11-23": "勤労感謝の日",
    "2025-11-24": "振替休日",
    "2026-01-01": "元日",
    "2026-01-12": "成人の日",
    "2026-02-11": "建国記念の日",
    "2026-02-23": "天皇誕生日",
    "2026-03-20": "春分の日",
    "2026-04-29": "昭和の日",
    "2026-05-03": "憲法記念日",
    "2026-05-04": "みどりの日",
    "2026-05-05": "こどもの日",
    "2026-05-06": "振替休日",
    "2026-07-20": "海の日",
    "2026-08-11": "山の日",
    "2026-09-21": "敬老の日",
    "2026-09-23": "秋分の日",
    "2026-10-12": "スポーツの日",
    "2026-11-03": "文化の日",
    "2026-11-23": "勤労感謝の日",
    "2027-01-01": "元日",
    "2027-01-11": "成人の日",
    "2027-02-11": "建国記念の日",
    "2027-02-23": "天皇誕生日",
    "2027-03-21": "春分の日",
    "2027-04-29": "昭和の日",
    "2027-05-03": "憲法記念日",
    "2027-05-04": "みどりの日",
    "2027-05-05": "こどもの日",
    "2027-07-19": "海の日",
    "2027-08-11": "山の日",
    "2027-09-20": "敬老の日",
    "2027-09-23": "秋分の日",
    "2027-10-11": "スポーツの日",
    "2027-11-03": "文化の日",
    "2027-11-23": "勤労感謝の日",
    "2028-01-01": "元日",
    "2028-01-10": "成人の日",
    "2028-02-11": "建国記念の日",
    "2028-02-23": "天皇誕生日",
    "2028-03-20": "春分の日",
    "2028-04-29": "昭和の日",
    "2028-05-03": "憲法記念日",
    "2028-05-04": "みどりの日",
    "2028-05-05": "こどもの日",
    "2028-07-17": "海の日",
    "2028-08-11": "山の日",
    "2028-09-18": "敬老の日",
    "2028-09-22": "秋分の日",
    "2028-10-09": "スポーツの日",
    "2028-11-03": "文化の日",
    "2028-11-23": "勤労感謝の日",
}


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status = status


def parse_dependencies(value: object) -> list[str]:
    if value is None:
        return []
    if isinstance(value, list):
        parts = [str(item).strip() for item in value]
    else:
        parts = [part.strip() for part in str(value).split(",")]
    return [part for part in parts if part]


def join_dependencies(ids: list[str]) -> str:
    return ",".join(ids)


def parse_date(value: object, field: str) -> str:
    text = str(value or "").strip()
    try:
        parsed = date.fromisoformat(text)
    except ValueError as exc:
        raise ApiError(f"{field} は YYYY-MM-DD 形式で指定してください") from exc
    return parsed.isoformat()


def parse_row_type(value: object) -> str:
    text = str(value or "task").strip().lower()
    if text not in ("task", "spacer"):
        raise ApiError("row_type は task または spacer です")
    return text


def parse_kind(value: object) -> str:
    text = str(value or "").strip().lower()
    if text not in ("leave", "holiday"):
        raise ApiError("kind は leave または holiday です")
    return text


def parse_index(value: object, length: int) -> int | None:
    if value is None:
        return None
    try:
        index = int(value)
    except (TypeError, ValueError) as exc:
        raise ApiError("index は整数で指定してください") from exc
    return max(0, min(index, length))


def parse_name(value: object, field: str = "name") -> str:
    name = str(value or "").strip()
    if not name:
        raise ApiError(f"{field} は必須です")
    if len(name) > NAME_MAX_LEN:
        raise ApiError(f"{field} は {NAME_MAX_LEN} 文字以内にしてください")
    return name


def parse_assignee(value: object) -> str:
    text = str(value or "").strip()
    if len(text) > NAME_MAX_LEN:
        raise ApiError(f"assignee は {NAME_MAX_LEN} 文字以内にしてください")
    return text


def parse_task_color(value: object, *, strict: bool = False) -> str:
    token = str(value or "").strip().lower()
    if not token:
        return ""
    if token in TASK_COLOR_TOKENS:
        return token
    if strict:
        raise ApiError(TASK_COLOR_ERROR)
    return ""


def copy_project_name(name: str) -> str:
    if len(name) + len(COPY_SUFFIX) <= NAME_MAX_LEN:
        return name + COPY_SUFFIX
    keep = NAME_MAX_LEN - len(COPY_SUFFIX)
    if keep < 1:
        return COPY_SUFFIX.strip()[:NAME_MAX_LEN]
    return name[:keep] + COPY_SUFFIX


def parse_login(value: object) -> str:
    login = str(value or "").strip().lower()
    if not LOGIN_RE.fullmatch(login):
        raise ApiError("ログイン ID は半角英数字と _ の 3〜32 文字です")
    return login


def public_user(user: dict, month_hours: float | None = None) -> dict:
    body = {
        "id": user["id"],
        "login": user["login"],
        "name": user["name"],
        "active": bool(user.get("active", True)),
    }
    if month_hours is not None:
        body["month_hours"] = month_hours
    return body


def public_session_user(user: dict) -> dict:
    return {"id": user["id"], "login": user["login"], "name": user["name"]}


def find_user(payload: dict, user_id: object) -> dict | None:
    wanted = str(user_id or "").strip()
    if not wanted:
        return None
    for user in payload.get("users") or []:
        if isinstance(user, dict) and user.get("id") == wanted:
            return user
    return None


def find_user_by_login(payload: dict, login: str) -> dict | None:
    for user in payload.get("users") or []:
        if isinstance(user, dict) and user.get("login") == login:
            return user
    return None


def active_users(payload: dict) -> list[dict]:
    return [
        user
        for user in payload.get("users") or []
        if isinstance(user, dict) and user.get("active", True)
    ]


def all_user_ids(payload: dict) -> set[str]:
    ids: set[str] = set()
    for user in payload.get("users") or []:
        if isinstance(user, dict):
            user_id = str(user.get("id") or "").strip()
            if user_id:
                ids.add(user_id)
    return ids


def unique_user_id(payload: dict, login: str) -> str:
    used = all_entity_ids(payload) | all_effort_ids(payload) | all_user_ids(payload)
    return unique_entity_id(login, "user", used)


def normalize_users(raw_users: object) -> list[dict]:
    if not isinstance(raw_users, list):
        return []
    seen_ids: set[str] = set()
    seen_logins: set[str] = set()
    users: list[dict] = []
    for raw in raw_users:
        if not isinstance(raw, dict):
            continue
        user_id = str(raw.get("id") or "").strip()
        login = str(raw.get("login") or "").strip().lower()
        name = str(raw.get("name") or "").strip()
        if not user_id or not ID_RE.fullmatch(user_id) or user_id in seen_ids:
            continue
        if not LOGIN_RE.fullmatch(login) or login in seen_logins:
            continue
        if not name or len(name) > NAME_MAX_LEN:
            continue
        seen_ids.add(user_id)
        seen_logins.add(login)
        users.append(
            {
                "id": user_id,
                "login": login,
                "name": name,
                "active": bool(raw.get("active", True)),
            }
        )
    return users


def attach_missing_effort_users(payload: dict, user_id: str) -> None:
    for row in payload.get("effort") or []:
        if isinstance(row, dict) and not str(row.get("user_id") or "").strip():
            row["user_id"] = user_id
    for pin in payload.get("effort_pins") or []:
        if isinstance(pin, dict) and not str(pin.get("user_id") or "").strip():
            pin["user_id"] = user_id


def ensure_csrf_token() -> str:
    token = session.get(SESSION_CSRF_KEY)
    if not isinstance(token, str) or not token:
        token = secrets.token_urlsafe(32)
        session[SESSION_CSRF_KEY] = token
    return token


def read_csrf_token() -> str:
    header = request.headers.get(CSRF_HEADER) or request.headers.get("X-Csrf-Token") or ""
    if header:
        return header.strip()
    if request.form.get("csrf_token"):
        return str(request.form.get("csrf_token") or "")
    body = request.get_json(silent=True)
    if isinstance(body, dict) and body.get("csrf_token"):
        return str(body.get("csrf_token") or "")
    return ""


def require_csrf() -> None:
    expected = session.get(SESSION_CSRF_KEY)
    provided = read_csrf_token()
    if not expected or not provided or not secrets.compare_digest(str(expected), provided):
        raise ApiError("不正な操作です", 400)


def request_fields() -> dict:
    if request.is_json:
        body = request.get_json(silent=True)
        return body if isinstance(body, dict) else {}
    return request.form.to_dict()


def is_safe_next(value: object) -> str:
    text = str(value or "").strip()
    if not text:
        return "/"
    parsed = urlparse(text)
    if parsed.scheme or parsed.netloc:
        return "/"
    path = parsed.path or ""
    if not path.startswith("/") or path.startswith("//"):
        return "/"
    if path.startswith("/login") or path.startswith("/setup") or path.startswith("/logout"):
        return "/"
    if path.startswith("/api/"):
        return "/"
    return text


def session_user_from(payload: dict) -> dict | None:
    user = find_user(payload, session.get(SESSION_USER_KEY))
    if user is None or not user.get("active", True):
        return None
    return user


def clear_session_user() -> None:
    session.pop(SESSION_USER_KEY, None)


def login_user(user: dict) -> None:
    session[SESSION_USER_KEY] = user["id"]
    ensure_csrf_token()


def wants_json_response() -> bool:
    if request.is_json:
        return True
    accept = request.headers.get("Accept") or ""
    return "application/json" in accept and "text/html" not in accept


def parse_effort_hours(value: object, field: str) -> float | None:
    if value is None or value == "":
        return None
    try:
        hours = float(value)
    except (TypeError, ValueError) as exc:
        raise ApiError(f"{field} は 0 から 24 の 0.25 刻みで指定してください") from exc
    if hours < 0 or hours > 24 or abs(hours * 4 - round(hours * 4)) > 1e-9:
        raise ApiError(f"{field} は 0 から 24 の 0.25 刻みで指定してください")
    return round(hours * 4) / 4


def parse_month_plan_hours(value: object, field: str) -> float | None:
    if value is None or value == "":
        return None
    try:
        hours = float(value)
    except (TypeError, ValueError) as exc:
        raise ApiError(
            f"{field} は 0 から {MONTH_PLAN_HOURS_MAX} の 0.25 刻みで指定してください"
        ) from exc
    if hours < 0 or hours > MONTH_PLAN_HOURS_MAX or abs(hours * 4 - round(hours * 4)) > 1e-9:
        raise ApiError(
            f"{field} は 0 から {MONTH_PLAN_HOURS_MAX} の 0.25 刻みで指定してください"
        )
    return round(hours * 4) / 4


def parse_month(value: object) -> str:
    text = str(value or "").strip()
    if not MONTH_RE.fullmatch(text):
        raise ApiError("month は YYYY-MM 形式で指定してください")
    return text


def current_month() -> str:
    return datetime.now().strftime("%Y-%m")


def all_days_off(payload: dict) -> list[dict]:
    items: list[dict] = []
    for project in payload.get("projects", []):
        for item in project.get("days_off") or []:
            if isinstance(item, dict):
                items.append(item)
    return items


def date_covered_by_off(date_str: str, days_off: list[dict]) -> dict | None:
    for item in days_off:
        start = str(item.get("start") or "")
        end = str(item.get("end") or "")
        if start and end and start <= date_str <= end:
            return item
    return None


def is_weekend(date_str: str) -> bool:
    parsed = date.fromisoformat(date_str)
    return parsed.weekday() >= 5


def is_national_holiday(date_str: str) -> bool:
    return date_str in NATIONAL_HOLIDAYS


def is_effort_blocked(date_str: str, payload: dict) -> bool:
    return (
        is_weekend(date_str)
        or is_national_holiday(date_str)
        or date_covered_by_off(date_str, all_days_off(payload)) is not None
    )


def effort_block_reason(date_str: str, payload: dict) -> str:
    covered = date_covered_by_off(date_str, all_days_off(payload))
    if covered is not None:
        return str(covered.get("name") or ("休日" if covered.get("kind") == "holiday" else "休暇"))
    if is_national_holiday(date_str):
        return NATIONAL_HOLIDAYS[date_str]
    parsed = date.fromisoformat(date_str)
    if parsed.weekday() == 6:
        return "日曜"
    if parsed.weekday() == 5:
        return "土曜"
    return "入力できない日"


def real_task_ids(payload: dict) -> set[str]:
    ids: set[str] = set()
    for project in payload.get("projects", []):
        for task in project.get("tasks") or []:
            if isinstance(task, dict) and not is_spacer(task):
                task_id = str(task.get("id") or "").strip()
                if task_id:
                    ids.add(task_id)
    return ids


def effort_routine_ids(payload: dict) -> set[str]:
    ids: set[str] = set()
    for item in payload.get("effort_routines") or []:
        if isinstance(item, dict):
            item_id = str(item.get("id") or "").strip()
            if item_id:
                ids.add(item_id)
    return ids


def effort_target_ids(payload: dict) -> set[str]:
    return real_task_ids(payload) | effort_routine_ids(payload)


def find_effort(payload: dict, effort_id: str) -> dict | None:
    for row in payload.get("effort") or []:
        if row.get("id") == effort_id:
            return row
    return None


def find_effort_by_date_task(
    payload: dict, date_str: str, task_id: str, user_id: str | None = None
) -> dict | None:
    for row in payload.get("effort") or []:
        if row.get("date") != date_str or row.get("task_id") != task_id:
            continue
        if user_id is not None and str(row.get("user_id") or "") != user_id:
            continue
        return row
    return None


def public_effort(row: dict) -> dict:
    body = {
        "id": row["id"],
        "date": row["date"],
        "task_id": row["task_id"],
        "planned": row.get("planned"),
        "hours": row.get("hours"),
        "note": row.get("note") or "",
    }
    user_id = str(row.get("user_id") or "").strip()
    if user_id:
        body["user_id"] = user_id
    return body


def public_effort_pin(pin: dict) -> dict:
    body = {"month": pin["month"], "task_id": pin["task_id"]}
    user_id = str(pin.get("user_id") or "").strip()
    if user_id:
        body["user_id"] = user_id
    return body


def first_user_id(payload: dict) -> str:
    for user in payload.get("users") or []:
        if isinstance(user, dict):
            user_id = str(user.get("id") or "").strip()
            if user_id:
                return user_id
    return ""


def resolve_pin_user_id(payload: dict, body: dict, me: dict) -> str:
    requested = str(body.get("user_id") or "").strip()
    if not requested:
        return me["id"]
    if find_user(payload, requested) is None:
        raise ApiError("ユーザーが見つかりません", 404)
    return requested


def all_effort_ids(payload: dict) -> set[str]:
    ids: set[str] = set()
    for row in payload.get("effort") or []:
        if isinstance(row, dict):
            row_id = str(row.get("id") or "").strip()
            if row_id:
                ids.add(row_id)
    return ids


def unique_effort_id(payload: dict) -> str:
    used = all_entity_ids(payload) | all_effort_ids(payload)
    return unique_entity_id("effort", "eff", used)


def drop_empty_effort(row: dict) -> bool:
    return row.get("planned") is None and row.get("hours") is None


def drop_effort_for_tasks(payload: dict, task_ids: set[str]) -> None:
    payload["effort"] = [
        row for row in payload.get("effort") or [] if row.get("task_id") not in task_ids
    ]
    payload["effort_pins"] = [
        pin for pin in payload.get("effort_pins") or [] if pin.get("task_id") not in task_ids
    ]


def drop_project_plans(payload: dict, project_id: str) -> None:
    payload["effort_project_plans"] = [
        row
        for row in payload.get("effort_project_plans") or []
        if row.get("project_id") != project_id
    ]


def drop_user_plans(payload: dict, project_id: str) -> None:
    payload["effort_user_plans"] = [
        row
        for row in payload.get("effort_user_plans") or []
        if row.get("project_id") != project_id
    ]


def drop_project_assignments(payload: dict, project_id: str) -> None:
    payload["project_assignments"] = [
        row
        for row in payload.get("project_assignments") or []
        if row.get("project_id") != project_id
    ]


def public_project_assignment(row: dict) -> dict:
    return {
        "project_id": row["project_id"],
        "user_id": row["user_id"],
        "month": row["month"],
    }


def user_month_hours(payload: dict, user_id: str, month: str) -> float:
    total = 0.0
    for row in payload.get("effort") or []:
        if not isinstance(row, dict):
            continue
        if str(row.get("user_id") or "") != user_id:
            continue
        if not str(row.get("date") or "").startswith(month):
            continue
        hours = row.get("hours")
        if hours is None:
            continue
        try:
            total += float(hours)
        except (TypeError, ValueError):
            continue
    return round(total * 4) / 4


def public_effort_project_plan(row: dict) -> dict:
    return {
        "project_id": row["project_id"],
        "month": row["month"],
        "hours": row["hours"],
    }


def public_effort_user_plan(row: dict) -> dict:
    return {
        "project_id": row["project_id"],
        "user_id": row["user_id"],
        "month": row["month"],
        "hours": row["hours"],
    }


def holidays_between(start: str | None, end: str | None) -> dict[str, str]:
    if not start and not end:
        return dict(NATIONAL_HOLIDAYS)
    items = {}
    for day, name in NATIONAL_HOLIDAYS.items():
        if start and day < start:
            continue
        if end and day > end:
            continue
        items[day] = name
    return items


def is_spacer(task: dict) -> bool:
    return task.get("row_type", "task") == "spacer"


def real_tasks(tasks: list[dict]) -> list[dict]:
    return [task for task in tasks if not is_spacer(task)]


def work_tasks(tasks: list[dict]) -> list[dict]:
    return real_tasks(tasks)


def spacer_dates(tasks: list[dict], raw: dict) -> tuple[str, str]:
    if raw.get("start") not in (None, "") and raw.get("end") not in (None, ""):
        start = parse_date(raw.get("start"), "start")
        end = parse_date(raw.get("end"), "end")
        return (start, start) if end < start else (start, end)
    candidates = real_tasks(tasks)
    if candidates:
        start = min(task["start"] for task in candidates)
        return start, start
    today = date.today().isoformat()
    return today, today


def parse_progress(value: object) -> int:
    try:
        progress = int(round(float(value)))
    except (TypeError, ValueError) as exc:
        raise ApiError("progress は 0 から 100 の数値で指定してください") from exc
    if progress < 0 or progress > 100:
        raise ApiError("progress は 0 から 100 の範囲で指定してください")
    return progress


def slug_id(name: str, prefix: str = "task") -> str:
    ascii_parts = re.findall(r"[a-z0-9]+", name.lower())
    base = "-".join(ascii_parts)[:40]
    suffix = uuid.uuid4().hex[:8]
    return f"{base}-{suffix}" if base else f"{prefix}-{suffix}"


def public_task(task: dict) -> dict:
    row = {
        "id": task["id"],
        "name": task["name"],
        "start": task["start"],
        "end": task["end"],
        "progress": task["progress"],
        "dependencies": task["dependencies"],
        "row_type": task.get("row_type", "task"),
    }
    if row["row_type"] != "spacer":
        text = str(task.get("assignee") or "").strip()
        row["assignee"] = text[:NAME_MAX_LEN]
        row["color"] = parse_task_color(task.get("color", ""), strict=False)
    return row


def public_day_off(item: dict) -> dict:
    return {
        "id": item["id"],
        "kind": item["kind"],
        "name": item["name"],
        "start": item["start"],
        "end": item["end"],
    }


def public_project(project: dict) -> dict:
    tasks = project.get("tasks") if isinstance(project.get("tasks"), list) else []
    return {
        "id": project["id"],
        "name": project["name"],
        "task_count": len(tasks),
        "closed": bool(project.get("closed")),
        "start": str(project.get("start") or ""),
        "end": str(project.get("end") or ""),
    }


def parse_closed(value: object) -> bool:
    if not isinstance(value, bool):
        raise ApiError("closed は true または false です")
    return value


def parse_optional_project_date(value: object, field: str) -> str:
    if value is None:
        return ""
    text = str(value).strip()
    if not text:
        return ""
    return parse_date(text, field)


def load_optional_project_date(value: object) -> str:
    text = str(value or "").strip()
    if not text:
        return ""
    try:
        return date.fromisoformat(text).isoformat()
    except ValueError:
        return ""


def apply_project_date_field(project: dict, field: str, value: object) -> None:
    parsed = parse_optional_project_date(value, field)
    other = "end" if field == "start" else "start"
    if parsed:
        project[field] = parsed
    else:
        project.pop(field, None)
    start = project.get("start") or ""
    end = project.get("end") or ""
    if start and end and start > end:
        project.pop(other, None)


def project_record(
    project_id: str,
    name: str,
    tasks: list,
    days_off: list,
    closed: bool = False,
    start: str = "",
    end: str = "",
) -> dict:
    record = {"id": project_id, "name": name, "tasks": tasks, "days_off": days_off}
    if closed:
        record["closed"] = True
    if start:
        record["start"] = start
    if end:
        record["end"] = end
    return record


def all_task_ids(payload: dict) -> set[str]:
    ids: set[str] = set()
    for project in payload["projects"]:
        for task in project.get("tasks", []):
            ids.add(task["id"])
    return ids


def all_entity_ids(payload: dict) -> set[str]:
    ids = all_task_ids(payload)
    for project in payload["projects"]:
        for item in project.get("days_off", []):
            ids.add(item["id"])
    ids.update(effort_routine_ids(payload))
    return ids


def public_effort_routine(item: dict) -> dict:
    return {"id": item["id"], "name": item["name"]}


def find_project(payload: dict, project_id: str) -> dict | None:
    return next((project for project in payload["projects"] if project["id"] == project_id), None)


def find_task_location(payload: dict, task_id: str) -> tuple[dict | None, dict | None]:
    for project in payload["projects"]:
        for task in project.get("tasks", []):
            if task["id"] == task_id:
                return project, task
    return None, None


def find_day_off_location(payload: dict, item_id: str) -> tuple[dict | None, dict | None]:
    for project in payload["projects"]:
        for item in project.get("days_off", []):
            if item["id"] == item_id:
                return project, item
    return None, None


def normalize_day_off(raw: dict, *, item_id: str, kind: str | None = None) -> dict:
    parsed_kind = parse_kind(kind or raw.get("kind"))
    default_name = "休日" if parsed_kind == "holiday" else "休暇"
    name = parse_name(raw.get("name") or default_name)
    start = parse_date(raw.get("start"), "start")
    end = parse_date(raw.get("end"), "end")
    if end < start:
        raise ApiError("end は start 以降の日付にしてください")
    return {
        "id": item_id,
        "kind": parsed_kind,
        "name": name,
        "start": start,
        "end": end,
    }


def try_normalize_day_off(raw: dict, *, item_id: str, kind: str | None = None) -> dict | None:
    try:
        return normalize_day_off(raw, item_id=item_id, kind=kind)
    except ApiError:
        return None


def duplicate_project(payload: dict, source: dict) -> dict:
    existing_ids = {project["id"] for project in payload["projects"]}
    used_ids = all_entity_ids(payload)
    name = copy_project_name(source["name"])
    project_id = slug_id(name, "project")
    while project_id in existing_ids or project_id == EFFORT_ROUTINE_PROJECT_ID or project_id in used_ids:
        project_id = slug_id(name, "project")
    used_ids.add(project_id)

    id_map: dict[str, str] = {}
    staged: list[dict] = []
    for task in source.get("tasks") or []:
        if not isinstance(task, dict):
            continue
        old_id = str(task.get("id") or "").strip()
        seed = str(task.get("name") or "row")
        prefix = "row" if is_spacer(task) else "task"
        new_id = unique_entity_id(seed, prefix, used_ids)
        if old_id:
            id_map[old_id] = new_id
        copied = dict(task)
        copied["id"] = new_id
        staged.append(copied)
    for task in staged:
        if is_spacer(task):
            continue
        deps = parse_dependencies(task.get("dependencies", ""))
        task["dependencies"] = join_dependencies(
            [id_map[dep] for dep in deps if dep in id_map]
        )

    tasks = [
        normalize_task(task, task_id=task["id"], tasks=staged)
        for task in staged
    ]
    days_off = []
    for item in source.get("days_off") or []:
        if not isinstance(item, dict):
            continue
        kind = str(item.get("kind") or "leave")
        new_id = unique_entity_id(str(item.get("name") or kind), kind, used_ids)
        days_off.append(normalize_day_off(item, item_id=new_id))
    return project_record(
        project_id,
        name,
        tasks,
        days_off,
        start=load_optional_project_date(source.get("start")),
        end=load_optional_project_date(source.get("end")),
    )


def project_tasks_csv(project: dict) -> str:
    tasks = project.get("tasks") or []
    names = {
        str(task.get("id") or ""): str(task.get("name") or "")
        for task in tasks
        if isinstance(task, dict)
    }
    buffer = StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["名前", "開始日", "終了日", "進捗", "依存先", "担当", "色"])
    for task in tasks:
        if not isinstance(task, dict) or is_spacer(task):
            continue
        dep_names = [
            names.get(dep, dep)
            for dep in parse_dependencies(task.get("dependencies", ""))
        ]
        writer.writerow(
            [
                task.get("name") or "",
                task.get("start") or "",
                task.get("end") or "",
                task.get("progress") or 0,
                ",".join(dep_names),
                task.get("assignee") or "",
                task.get("color") or "",
            ]
        )
    return buffer.getvalue()


def unique_entity_id(seed: str, prefix: str, used_ids: set[str]) -> str:
    item_id = slug_id(seed, prefix)
    while item_id in used_ids:
        item_id = slug_id(seed, prefix)
    used_ids.add(item_id)
    return item_id


def migrate_project_rows(raw: dict, used_ids: set[str]) -> tuple[list[dict], list[dict]]:
    raw_tasks = raw.get("tasks") if isinstance(raw.get("tasks"), list) else []
    raw_offs = raw.get("days_off") if isinstance(raw.get("days_off"), list) else []
    tasks: list[dict] = []
    pending_offs: list[tuple[str | None, dict]] = []

    for task in raw_tasks:
        if not isinstance(task, dict):
            continue
        row_type = str(task.get("row_type") or "task").strip().lower()
        if row_type in ("leave", "holiday"):
            pending_offs.append((row_type, task))
            continue
        if row_type != "spacer":
            task["color"] = parse_task_color(task.get("color"), strict=False)
            text = str(task.get("assignee") or "").strip()
            task["assignee"] = text[:NAME_MAX_LEN]
        tasks.append(task)
        task_id = str(task.get("id") or "").strip()
        if task_id:
            used_ids.add(task_id)

    days_off: list[dict] = []
    for raw_off in raw_offs:
        if isinstance(raw_off, dict):
            pending_offs.append((None, raw_off))

    for kind, raw_off in pending_offs:
        seed_kind = kind or str(raw_off.get("kind") or "leave").strip().lower()
        prefix = seed_kind if seed_kind in ("leave", "holiday") else "leave"
        item_id = str(raw_off.get("id") or "").strip()
        if not item_id or not ID_RE.fullmatch(item_id) or item_id in used_ids:
            item_id = unique_entity_id(str(raw_off.get("name") or prefix), prefix, used_ids)
        else:
            used_ids.add(item_id)
        item = try_normalize_day_off(raw_off, item_id=item_id, kind=kind)
        if item is not None:
            days_off.append(item)
    return tasks, days_off


def normalize_effort_routines(raw_routines: object, payload: dict) -> list[dict]:
    if not isinstance(raw_routines, list):
        return []
    used_ids = all_entity_ids(payload)
    seen: set[str] = set()
    items: list[dict] = []
    for raw in raw_routines:
        if not isinstance(raw, dict):
            continue
        try:
            name = parse_name(raw.get("name"))
        except ApiError:
            continue
        item_id = str(raw.get("id") or "").strip()
        if not item_id or not ID_RE.fullmatch(item_id) or item_id in used_ids or item_id in seen:
            item_id = unique_entity_id(name, "routine", used_ids)
        else:
            used_ids.add(item_id)
        if item_id in seen:
            continue
        seen.add(item_id)
        items.append({"id": item_id, "name": name})
    return items


def normalize_effort_list(raw_effort: object, payload: dict) -> list[dict]:
    if not isinstance(raw_effort, list):
        return []
    known_tasks = effort_target_ids(payload)
    used_ids = all_entity_ids(payload)
    seen_keys: set[tuple[str, str, str]] = set()
    rows: list[dict] = []
    for raw in raw_effort:
        if not isinstance(raw, dict):
            continue
        try:
            date_str = parse_date(raw.get("date"), "date")
        except ApiError:
            continue
        task_id = str(raw.get("task_id") or "").strip()
        if not task_id or task_id not in known_tasks:
            continue
        if is_effort_blocked(date_str, payload):
            continue
        try:
            planned = parse_effort_hours(raw.get("planned"), "planned") if "planned" in raw else None
            hours = parse_effort_hours(raw.get("hours"), "hours") if "hours" in raw else None
        except ApiError:
            continue
        if planned is None and hours is None:
            continue
        user_id = str(raw.get("user_id") or "").strip()
        key = (date_str, task_id, user_id)
        if key in seen_keys:
            continue
        seen_keys.add(key)
        row_id = str(raw.get("id") or "").strip()
        if not row_id or not ID_RE.fullmatch(row_id) or row_id in used_ids:
            row_id = unique_entity_id("effort", "eff", used_ids)
        else:
            used_ids.add(row_id)
        row = {
            "id": row_id,
            "date": date_str,
            "task_id": task_id,
            "planned": planned,
            "hours": hours,
            "note": str(raw.get("note") or ""),
        }
        if user_id:
            row["user_id"] = user_id
        rows.append(row)
    return rows


def normalize_effort_pins(raw_pins: object, payload: dict) -> list[dict]:
    if not isinstance(raw_pins, list):
        return []
    known_tasks = effort_target_ids(payload)
    known_users = all_user_ids(payload)
    fallback = first_user_id(payload)
    seen: set[tuple[str, str, str]] = set()
    pins: list[dict] = []
    for raw in raw_pins:
        if not isinstance(raw, dict):
            continue
        try:
            month = parse_month(raw.get("month"))
        except ApiError:
            continue
        task_id = str(raw.get("task_id") or "").strip()
        if not task_id or task_id not in known_tasks:
            continue
        user_id = str(raw.get("user_id") or "").strip() or fallback
        if user_id and user_id not in known_users:
            continue
        key = (month, task_id, user_id)
        if key in seen:
            continue
        seen.add(key)
        pin = {"month": month, "task_id": task_id}
        if user_id:
            pin["user_id"] = user_id
        pins.append(pin)
    return pins


def known_plan_project_ids(payload: dict) -> set[str]:
    ids = {project["id"] for project in payload.get("projects") or []}
    ids.add(EFFORT_ROUTINE_PROJECT_ID)
    return ids


def normalize_effort_project_plans(raw_plans: object, payload: dict) -> list[dict]:
    if not isinstance(raw_plans, list):
        return []
    known = known_plan_project_ids(payload)
    seen: set[tuple[str, str]] = set()
    plans: list[dict] = []
    for raw in raw_plans:
        if not isinstance(raw, dict):
            continue
        project_id = str(raw.get("project_id") or "").strip()
        if project_id not in known:
            continue
        try:
            month = parse_month(raw.get("month"))
            hours = parse_month_plan_hours(raw.get("hours"), "hours")
        except ApiError:
            continue
        if hours is None:
            continue
        key = (month, project_id)
        if key in seen:
            continue
        seen.add(key)
        plans.append({"project_id": project_id, "month": month, "hours": hours})
    return plans


def known_user_plan_project_ids(payload: dict) -> set[str]:
    return {project["id"] for project in payload.get("projects") or []}


def normalize_effort_user_plans(raw_plans: object, payload: dict) -> list[dict]:
    if not isinstance(raw_plans, list):
        return []
    known_projects = known_user_plan_project_ids(payload)
    known_users = all_user_ids(payload)
    seen: set[tuple[str, str, str]] = set()
    plans: list[dict] = []
    for raw in raw_plans:
        if not isinstance(raw, dict):
            continue
        project_id = str(raw.get("project_id") or "").strip()
        user_id = str(raw.get("user_id") or "").strip()
        if project_id not in known_projects or user_id not in known_users:
            continue
        try:
            month = parse_month(raw.get("month"))
            hours = parse_month_plan_hours(raw.get("hours"), "hours")
        except ApiError:
            continue
        if hours is None:
            continue
        key = (project_id, user_id, month)
        if key in seen:
            continue
        seen.add(key)
        plans.append(
            {
                "project_id": project_id,
                "user_id": user_id,
                "month": month,
                "hours": hours,
            }
        )
    return plans


def normalize_project_assignments(raw_rows: object, payload: dict) -> list[dict]:
    if not isinstance(raw_rows, list):
        return []
    known_projects = {
        str(project.get("id") or "").strip()
        for project in payload.get("projects") or []
        if isinstance(project, dict) and str(project.get("id") or "").strip()
    }
    known_users = all_user_ids(payload)
    seen: set[tuple[str, str, str]] = set()
    rows: list[dict] = []
    fallback = current_month()
    for raw in raw_rows:
        if not isinstance(raw, dict):
            continue
        project_id = str(raw.get("project_id") or "").strip()
        user_id = str(raw.get("user_id") or "").strip()
        if project_id not in known_projects or user_id not in known_users:
            continue
        month_raw = str(raw.get("month") or "").strip()
        month = month_raw if MONTH_RE.fullmatch(month_raw) else fallback
        key = (project_id, user_id, month)
        if key in seen:
            continue
        seen.add(key)
        rows.append({"project_id": project_id, "user_id": user_id, "month": month})
    return rows


def attach_effort(payload: dict, raw: dict) -> dict:
    payload["users"] = normalize_users(raw.get("users"))
    payload["effort_routines"] = normalize_effort_routines(raw.get("effort_routines"), payload)
    payload["effort"] = normalize_effort_list(raw.get("effort"), payload)
    payload["effort_pins"] = normalize_effort_pins(raw.get("effort_pins"), payload)
    payload["effort_project_plans"] = normalize_effort_project_plans(
        raw.get("effort_project_plans"), payload
    )
    payload["effort_user_plans"] = normalize_effort_user_plans(
        raw.get("effort_user_plans"), payload
    )
    payload["project_assignments"] = normalize_project_assignments(
        raw.get("project_assignments"), payload
    )
    return payload


def parse_file_version(raw: dict) -> None:
    if "version" not in raw:
        return
    value = raw["version"]
    if isinstance(value, bool) or not isinstance(value, int):
        raise ApiError("version が不正です", 500)
    if value < 1:
        raise ApiError("version が不正です", 500)
    if value > SCHEMA_VERSION_MAX:
        raise ApiError("このデータは新しい版です", 500)


def envelope_version(payload: dict) -> int:
    users = payload.get("users") or []
    if users:
        return 2
    stored = payload.get("version")
    if stored == 2:
        return 2
    return 1


def envelope_payload(payload: dict) -> dict:
    return {
        "version": envelope_version(payload),
        "users": payload.get("users") or [],
        "projects": payload.get("projects") or [],
        "effort": payload.get("effort") or [],
        "effort_pins": payload.get("effort_pins") or [],
        "effort_routines": payload.get("effort_routines") or [],
        "effort_project_plans": payload.get("effort_project_plans") or [],
        "effort_user_plans": payload.get("effort_user_plans") or [],
        "project_assignments": payload.get("project_assignments") or [],
    }


def users_need_persist(raw: dict, normalized: dict) -> bool:
    if not isinstance(raw.get("users"), list):
        return False
    return raw.get("users") != normalized.get("users")


def assignments_need_persist(raw: dict, normalized: dict) -> bool:
    if not isinstance(raw.get("project_assignments"), list):
        return False
    return raw.get("project_assignments") != normalized.get("project_assignments")


def effort_needs_persist(raw: dict, normalized: dict) -> bool:
    if (
        not isinstance(raw.get("effort"), list)
        and not isinstance(raw.get("effort_pins"), list)
        and not isinstance(raw.get("effort_routines"), list)
        and not isinstance(raw.get("effort_project_plans"), list)
        and not isinstance(raw.get("effort_user_plans"), list)
    ):
        return False
    return (
        raw.get("effort") != normalized.get("effort")
        or raw.get("effort_pins") != normalized.get("effort_pins")
        or raw.get("effort_routines") != normalized.get("effort_routines")
        or raw.get("effort_project_plans") != normalized.get("effort_project_plans")
        or raw.get("effort_user_plans") != normalized.get("effort_user_plans")
    )


def _normalize_payload_core(payload: dict) -> dict:
    used_ids: set[str] = set()
    if isinstance(payload.get("projects"), list):
        projects = []
        seen_ids: set[str] = set()
        for raw in payload["projects"]:
            if not isinstance(raw, dict):
                continue
            project_id = str(raw.get("id") or "").strip()
            name = str(raw.get("name") or "").strip() or "無題のプロジェクト"
            if not project_id or not ID_RE.fullmatch(project_id):
                project_id = slug_id(name, "project")
            while project_id in seen_ids:
                project_id = slug_id(name, "project")
            seen_ids.add(project_id)
            tasks, days_off = migrate_project_rows(raw, used_ids)
            projects.append(
                project_record(
                    project_id,
                    name,
                    tasks,
                    days_off,
                    closed=raw.get("closed") is True,
                    start=load_optional_project_date(raw.get("start")),
                    end=load_optional_project_date(raw.get("end")),
                )
            )
        return attach_effort({"projects": projects}, payload)

    tasks, days_off = migrate_project_rows(payload, used_ids)
    return attach_effort(
        {
            "projects": [
                {
                    "id": DEFAULT_PROJECT_ID,
                    "name": DEFAULT_PROJECT_NAME,
                    "tasks": tasks,
                    "days_off": days_off,
                }
            ]
        },
        payload,
    )


def normalize_payload(payload: dict) -> dict:
    return envelope_payload(_normalize_payload_core(payload))


def seed_data_file() -> None:
    if DATA_PATH.exists() or not EXAMPLE_PATH.exists():
        return
    DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(EXAMPLE_PATH, DATA_PATH)


def rotate_backup() -> None:
    if not DATA_PATH.exists():
        return
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    dest = BACKUP_DIR / f"tasks-{stamp}.json"
    suffix = 1
    while dest.exists():
        dest = BACKUP_DIR / f"tasks-{stamp}-{suffix}.json"
        suffix += 1
    shutil.copy2(DATA_PATH, dest)
    backups = sorted(BACKUP_DIR.glob("tasks-*.json"), key=lambda path: path.name, reverse=True)
    for old in backups[BACKUP_KEEP:]:
        old.unlink(missing_ok=True)


def has_legacy_off_tasks(payload: dict) -> bool:
    projects = payload.get("projects") if isinstance(payload.get("projects"), list) else None
    task_lists = [project.get("tasks") for project in projects] if projects is not None else [payload.get("tasks")]
    for tasks in task_lists:
        if not isinstance(tasks, list):
            continue
        for task in tasks:
            if isinstance(task, dict) and str(task.get("row_type") or "").strip().lower() in ("leave", "holiday"):
                return True
    return False


def load_payload() -> dict:
    seed_data_file()
    if not DATA_PATH.exists():
        return envelope_payload(
            {
                "users": [],
                "projects": [],
                "effort": [],
                "effort_pins": [],
                "effort_routines": [],
                "effort_project_plans": [],
                "effort_user_plans": [],
                "project_assignments": [],
            }
        )
    with DATA_PATH.open(encoding="utf-8") as handle:
        payload = json.load(handle)
    if not isinstance(payload, dict):
        raise ApiError("tasks.json の形式が正しくありません", 500)
    parse_file_version(payload)
    should_persist = has_legacy_off_tasks(payload)
    normalized = normalize_payload(payload)
    if (
        should_persist
        or effort_needs_persist(payload, normalized)
        or users_need_persist(payload, normalized)
        or assignments_need_persist(payload, normalized)
    ):
        save_payload(normalized)
    return normalized


def save_payload(payload: dict) -> None:
    DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    rotate_backup()
    ordered = envelope_payload(payload)
    tmp_path = DATA_PATH.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as handle:
        json.dump(ordered, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    tmp_path.replace(DATA_PATH)


def resolve_project_id(payload: dict, requested: object) -> str:
    project_id = str(requested or "").strip()
    if project_id:
        if find_project(payload, project_id) is None:
            raise ApiError("プロジェクトが見つかりません", 404)
        return project_id
    if len(payload["projects"]) == 1:
        return payload["projects"][0]["id"]
    if not payload["projects"]:
        raise ApiError("先にプロジェクトを追加してください")
    raise ApiError("project_id を指定してください")


def has_cycle(tasks: list[dict]) -> bool:
    graph = {task["id"]: parse_dependencies(task["dependencies"]) for task in tasks}
    visiting: set[str] = set()
    visited: set[str] = set()

    def dfs(node: str) -> bool:
        if node in visiting:
            return True
        if node in visited:
            return False
        visiting.add(node)
        for nxt in graph.get(node, []):
            if nxt in graph and dfs(nxt):
                return True
        visiting.remove(node)
        visited.add(node)
        return False

    return any(dfs(task_id) for task_id in graph)


def validate_dependencies(task_id: str, dependencies: list[str], tasks: list[dict]) -> None:
    known_ids = {task["id"] for task in work_tasks(tasks)}
    for dep_id in dependencies:
        if dep_id == task_id:
            raise ApiError("自分自身を依存先にはできません")
        if dep_id not in known_ids:
            raise ApiError(f"依存先のタスクが見つかりません: {dep_id}")


def normalize_task(raw: dict, *, task_id: str, tasks: list[dict]) -> dict:
    row_type = parse_row_type(raw.get("row_type", "task"))
    if row_type == "spacer":
        start, end = spacer_dates(tasks, raw)
        return {
            "id": task_id,
            "name": "",
            "start": start,
            "end": end,
            "progress": 0,
            "dependencies": "",
            "row_type": "spacer",
        }

    name = parse_name(raw.get("name"))
    start = parse_date(raw.get("start"), "start")
    end = parse_date(raw.get("end"), "end")
    if end < start:
        raise ApiError("end は start 以降の日付にしてください")

    return {
        "id": task_id,
        "name": name,
        "start": start,
        "end": end,
        "progress": parse_progress(raw.get("progress", 0)),
        "dependencies": join_dependencies(parse_dependencies(raw.get("dependencies", ""))),
        "row_type": "task",
        "assignee": parse_assignee(raw.get("assignee", "")),
        "color": parse_task_color(raw.get("color", ""), strict=False),
    }


@app.errorhandler(ApiError)
def handle_api_error(error: ApiError):
    return jsonify({"error": error.message}), error.status


def spa_page():
    with _lock:
        payload = load_payload()
        user = session_user_from(payload)
    if user is None:
        return redirect(gate_location())
    ensure_csrf_token()
    projects = payload.get("projects") or []
    nav_project_id = projects[0]["id"] if projects else ""
    path = (request.path or "").rstrip("/") or "/"
    users_view = "assignments" if path == "/users/assignments" else "list"
    return render_template(
        "index.html",
        current_user=public_session_user(user),
        csrf_token=session[SESSION_CSRF_KEY],
        nav_project_id=nav_project_id,
        users_view=users_view,
    )


def gate_location(next_path: str | None = None) -> str:
    with _lock:
        payload = load_payload()
        users = payload.get("users") or []
    if not users:
        return "/setup"
    target = "/login"
    safe_next = is_safe_next(next_path) if next_path else "/"
    if safe_next and safe_next != "/":
        target += "?next=" + quote(safe_next)
    return target


def current_page_user() -> dict:
    with _lock:
        payload = load_payload()
        user = session_user_from(payload)
    if user is None:
        raise ApiError("ログインしてください", 401)
    return user


@app.before_request
def protect_workspace():
    if request.endpoint == "static" or (request.path or "").startswith("/static/"):
        return None
    configure_secret_key()
    ensure_csrf_token()
    path = request.path or ""
    if request.method in ("POST", "PATCH", "DELETE", "PUT"):
        require_csrf()

    public_exact = {
        "/setup",
        "/login",
        "/logout",
        "/api/session",
    }
    if path in public_exact:
        return None

    with _lock:
        payload = load_payload()
        user = session_user_from(payload)
        has_users = bool(payload.get("users"))

    if user is not None:
        return None

    if path.startswith("/api/"):
        raise ApiError("ログインしてください", 401)
    if not has_users:
        return redirect("/setup")
    return redirect(gate_location(path + (("?" + request.query_string.decode()) if request.query_string else "")))


@app.get("/")
def dashboard_page():
    return spa_page()


@app.get("/project/<project_id>")
def project_page(project_id: str):
    return spa_page()


@app.get("/project/<project_id>/calendar")
def project_calendar_page(project_id: str):
    return spa_page()


@app.get("/project/<project_id>/tasks")
def project_tasks_page(project_id: str):
    return spa_page()


@app.get("/project/<project_id>/effort")
def project_effort_page(project_id: str):
    return spa_page()


@app.get("/effort")
def effort_page():
    return spa_page()


@app.get("/effort/<user_id>")
def effort_user_page(user_id: str):
    return spa_page()


@app.get("/users")
def users_page():
    return spa_page()


@app.get("/users/assignments")
def users_assignments_page():
    return spa_page()


@app.get("/projects")
def projects_page():
    return spa_page()


def render_gate(template: str, **extra):
    ensure_csrf_token()
    error = extra.pop("error", "")
    return render_template(
        template,
        csrf_token=session[SESSION_CSRF_KEY],
        error=error,
        **extra,
    )


@app.get("/setup")
def setup_page():
    with _lock:
        payload = load_payload()
        if payload.get("users"):
            if session_user_from(payload):
                return redirect("/")
            return redirect("/login")
        if session_user_from(payload):
            clear_session_user()
    return render_gate(
        "setup.html",
        next_path=is_safe_next(request.args.get("next")),
    )


@app.post("/setup")
def setup_create():
    with _lock:
        payload = load_payload()
        if payload.get("users"):
            if wants_json_response() or request.is_json:
                raise ApiError("最初の人は既にいます")
            return redirect("/login")
        fields = request_fields()
        try:
            login = parse_login(fields.get("login"))
            name = parse_name(fields.get("name"), "表示名")
        except ApiError as err:
            if wants_json_response() or request.is_json:
                raise
            return render_gate(
                "setup.html",
                error=err.message,
                next_path=is_safe_next(fields.get("next") or request.args.get("next")),
            ), err.status
        user_id = unique_user_id(payload, login)
        user = {
            "id": user_id,
            "login": login,
            "name": name,
            "active": True,
        }
        payload["users"] = [user]
        attach_missing_effort_users(payload, user_id)
        payload["version"] = 2
        save_payload(payload)
        login_user(user)
    next_path = is_safe_next(fields.get("next") or request.args.get("next"))
    if wants_json_response() or request.is_json:
        return jsonify(public_session_user(user)), 201
    return redirect(next_path)


@app.get("/login")
def login_page():
    with _lock:
        payload = load_payload()
        users = payload.get("users") or []
        user = session_user_from(payload)
    if not users:
        return redirect("/setup")
    if user is not None:
        return redirect(is_safe_next(request.args.get("next")))
    return render_gate(
        "login.html",
        next_path=is_safe_next(request.args.get("next")),
    )


@app.get("/logout")
def logout_page():
    clear_session_user()
    return redirect("/login")


@app.get("/api/session")
def get_session():
    user = current_page_user()
    return jsonify(public_session_user(user))


@app.post("/api/session")
def create_session():
    fields = request_fields()
    login = str(fields.get("login") or "").strip().lower()
    with _lock:
        payload = load_payload()
        user = find_user_by_login(payload, login)
        if user is None:
            message = "ログイン ID が違います。"
        elif not user.get("active", True):
            message = "このアカウントは停止されています。"
        else:
            message = ""
        if message:
            if request.is_json or wants_json_response():
                raise ApiError(message)
            return render_gate(
                "login.html",
                error=message,
                next_path=is_safe_next(fields.get("next") or request.args.get("next")),
            ), 400
        login_user(user)
    next_path = is_safe_next(fields.get("next") or request.args.get("next"))
    if wants_json_response() or request.is_json:
        body = public_session_user(user)
        return jsonify(body)
    return redirect(next_path)


@app.delete("/api/session")
def delete_session():
    clear_session_user()
    return ("", 204)


def require_json_object() -> dict:
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ApiError("JSON オブジェクトを送信してください")
    return body


def effort_board_payload(
    payload: dict, from_date: str | None, to_date: str | None, me: dict | None = None
) -> dict:
    effort_rows = [
        public_effort(row)
        for row in payload.get("effort") or []
        if (not from_date or row["date"] >= from_date) and (not to_date or row["date"] <= to_date)
    ]
    projects = []
    for project in payload.get("projects") or []:
        projects.append(
            {
                "id": project["id"],
                "name": project["name"],
                "closed": bool(project.get("closed")),
                "tasks": [
                    public_task(task)
                    for task in project.get("tasks") or []
                    if not is_spacer(task)
                ],
                "days_off": [public_day_off(item) for item in project.get("days_off") or []],
            }
        )
    return {
        "from": from_date,
        "to": to_date,
        "holidays": dict(NATIONAL_HOLIDAYS),
        "me": public_session_user(me) if me else None,
        "users": [public_user(user) for user in payload.get("users") or []],
        "effort": effort_rows,
        "effort_pins": [public_effort_pin(pin) for pin in payload.get("effort_pins") or []],
        "effort_routines": [
            public_effort_routine(item) for item in payload.get("effort_routines") or []
        ],
        "effort_project_plans": [
            public_effort_project_plan(row)
            for row in payload.get("effort_project_plans") or []
        ],
        "effort_user_plans": [
            public_effort_user_plan(row)
            for row in payload.get("effort_user_plans") or []
        ],
        "project_assignments": [
            public_project_assignment(row)
            for row in payload.get("project_assignments") or []
        ],
        "projects": projects,
    }


def upsert_effort_row(payload: dict, body: dict, current: dict | None, user_id: str) -> dict:
    date_str = parse_date(body["date"] if "date" in body else (current or {}).get("date"), "date")
    task_id = str(body.get("task_id") or (current or {}).get("task_id") or "").strip()
    if not task_id:
        raise ApiError("task_id は必須です")
    if task_id not in effort_target_ids(payload):
        raise ApiError("タスクが見つかりません", 404)
    if is_effort_blocked(date_str, payload):
        raise ApiError(f"{effort_block_reason(date_str, payload)}のため工数を入力できません")

    other = find_effort_by_date_task(payload, date_str, task_id, user_id)
    if current is not None and other is not None and other is not current:
        payload["effort"] = [row for row in payload["effort"] if row is not other]
        other = None
    existing = current or other
    planned = existing.get("planned") if existing else None
    hours = existing.get("hours") if existing else None
    note = existing.get("note") if existing else ""
    if "planned" in body:
        planned = parse_effort_hours(body.get("planned"), "planned")
    if "hours" in body:
        hours = parse_effort_hours(body.get("hours"), "hours")
    if "note" in body:
        note = str(body.get("note") or "")
    if planned is None and hours is None:
        if existing:
            payload["effort"] = [row for row in payload["effort"] if row is not existing]
        return {"deleted": True, "id": existing["id"] if existing else None}

    if existing:
        existing["date"] = date_str
        existing["task_id"] = task_id
        existing["user_id"] = user_id
        existing["planned"] = planned
        existing["hours"] = hours
        existing["note"] = note
        return existing

    row = {
        "id": unique_effort_id(payload),
        "date": date_str,
        "task_id": task_id,
        "user_id": user_id,
        "planned": planned,
        "hours": hours,
        "note": note,
    }
    payload.setdefault("effort", []).append(row)
    return row


@app.get("/api/dashboard")
def dashboard_data():
    with _lock:
        payload = load_payload()
    return jsonify(
        {
            "projects": [
                {
                    "id": project["id"],
                    "name": project["name"],
                    "closed": bool(project.get("closed")),
                    "tasks": [public_task(task) for task in project.get("tasks", [])],
                }
                for project in payload["projects"]
            ]
        }
    )


@app.get("/api/projects")
def list_projects():
    with _lock:
        payload = load_payload()
    return jsonify({"projects": [public_project(project) for project in payload["projects"]]})


@app.post("/api/projects")
def create_project():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ApiError("JSON オブジェクトを送信してください")

    name = parse_name(body.get("name"))
    requested_id = str(body.get("id") or "").strip()
    if requested_id and not ID_RE.fullmatch(requested_id):
        raise ApiError("id は英数字、ハイフン、アンダースコアのみ使えます")

    with _lock:
        payload = load_payload()
        existing_ids = {project["id"] for project in payload["projects"]}
        if requested_id:
            if requested_id == EFFORT_ROUTINE_PROJECT_ID:
                raise ApiError("この id は使えません")
            if requested_id in existing_ids:
                raise ApiError("同じ id のプロジェクトが既にあります", 409)
            project_id = requested_id
        else:
            project_id = slug_id(name, "project")
            while project_id in existing_ids or project_id == EFFORT_ROUTINE_PROJECT_ID:
                project_id = slug_id(name, "project")
        project = project_record(project_id, name, [], [])
        payload["projects"].append(project)
        save_payload(payload)

    return jsonify(public_project(project)), 201


@app.patch("/api/projects/<project_id>")
def update_project(project_id: str):
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ApiError("JSON オブジェクトを送信してください")
    if "id" in body and str(body["id"]) != project_id:
        raise ApiError("id は変更できません")

    with _lock:
        payload = load_payload()
        project = find_project(payload, project_id)
        if project is None:
            raise ApiError("プロジェクトが見つかりません", 404)
        if "name" in body:
            project["name"] = parse_name(body.get("name"))
        if "closed" in body:
            if parse_closed(body.get("closed")):
                project["closed"] = True
            else:
                project.pop("closed", None)
        if "start" in body:
            apply_project_date_field(project, "start", body.get("start"))
        if "end" in body:
            apply_project_date_field(project, "end", body.get("end"))
        save_payload(payload)

    return jsonify(public_project(project))


@app.post("/api/projects/<project_id>/duplicate")
def duplicate_project_route(project_id: str):
    with _lock:
        payload = load_payload()
        source = find_project(payload, project_id)
        if source is None:
            raise ApiError("プロジェクトが見つかりません", 404)
        copied = duplicate_project(payload, source)
        payload["projects"].append(copied)
        save_payload(payload)

    return jsonify(public_project(copied)), 201


@app.get("/api/projects/<project_id>/csv")
def export_project_csv(project_id: str):
    with _lock:
        payload = load_payload()
        project = find_project(payload, project_id)
        if project is None:
            raise ApiError("プロジェクトが見つかりません", 404)
        filename = f"{project['name']}.csv".replace("\r", "").replace("\n", "")
        body = project_tasks_csv(project)
    quoted = quote(filename)
    return Response(
        ("\ufeff" + body).encode("utf-8"),
        mimetype="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": "attachment; filename=project.csv; filename*=UTF-8''" + quoted
        },
    )


@app.delete("/api/projects/<project_id>")
def delete_project(project_id: str):
    with _lock:
        payload = load_payload()
        project = find_project(payload, project_id)
        if project is None:
            raise ApiError("プロジェクトが見つかりません", 404)
        task_ids = {
            task["id"]
            for task in project.get("tasks") or []
            if isinstance(task, dict) and task.get("id")
        }
        payload["projects"] = [item for item in payload["projects"] if item["id"] != project_id]
        drop_effort_for_tasks(payload, task_ids)
        drop_project_plans(payload, project_id)
        drop_user_plans(payload, project_id)
        drop_project_assignments(payload, project_id)
        save_payload(payload)

    return ("", 204)


@app.get("/api/tasks")
def list_tasks():
    with _lock:
        payload = load_payload()
        project_id = resolve_project_id(payload, request.args.get("project_id"))
        project = find_project(payload, project_id)
        assert project is not None
        tasks = project["tasks"]
        days_off = project.get("days_off") or []
    return jsonify(
        {
            "project_id": project_id,
            "tasks": [public_task(task) for task in tasks],
            "days_off": [public_day_off(item) for item in days_off],
        }
    )


@app.post("/api/tasks")
def create_task():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ApiError("JSON オブジェクトを送信してください")

    requested_id = str(body.get("id") or "").strip()
    if requested_id and not ID_RE.fullmatch(requested_id):
        raise ApiError("id は英数字、ハイフン、アンダースコアのみ使えます")

    with _lock:
        payload = load_payload()
        project_id = resolve_project_id(payload, body.get("project_id"))
        project = find_project(payload, project_id)
        assert project is not None
        tasks = project["tasks"]
        existing_ids = all_entity_ids(payload)

        if requested_id:
            if requested_id in existing_ids:
                raise ApiError("同じ id のタスクが既にあります", 409)
            task_id = requested_id
        else:
            seed_name = str(body.get("name") or "")
            if parse_row_type(body.get("row_type", "task")) == "spacer":
                seed_name = "row"
            task_id = slug_id(seed_name)
            while task_id in existing_ids:
                task_id = slug_id(seed_name)

        task = normalize_task(body, task_id=task_id, tasks=tasks)
        if not is_spacer(task):
            parse_task_color(body.get("color"), strict=True)
            validate_dependencies(task_id, parse_dependencies(task["dependencies"]), tasks)
        insert_at = parse_index(body.get("index"), len(tasks))
        if insert_at is None:
            tasks.append(task)
        else:
            tasks.insert(insert_at, task)
        if has_cycle(tasks):
            raise ApiError("依存関係が循環しています")
        save_payload(payload)

    return jsonify(public_task(task)), 201


@app.patch("/api/tasks/<task_id>")
def update_task(task_id: str):
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ApiError("JSON オブジェクトを送信してください")
    if "id" in body and str(body["id"]) != task_id:
        raise ApiError("id は変更できません")

    with _lock:
        payload = load_payload()
        project, current = find_task_location(payload, task_id)
        if project is None or current is None:
            raise ApiError("タスクが見つかりません", 404)

        merged = dict(current)
        for field in ("name", "start", "end", "progress", "dependencies", "row_type", "assignee", "color"):
            if field in body:
                merged[field] = body[field]
        if "color" in body:
            parse_task_color(body.get("color"), strict=True)

        updated = normalize_task(merged, task_id=task_id, tasks=project["tasks"])
        others = [task for task in project["tasks"] if task["id"] != task_id]
        if not is_spacer(updated):
            validate_dependencies(
                task_id,
                parse_dependencies(updated["dependencies"]),
                others + [updated],
            )
        next_tasks = others + [updated]
        if has_cycle(next_tasks):
            raise ApiError("依存関係が循環しています")

        if "index" in body:
            dest = parse_index(body.get("index"), len(others))
            if dest is None:
                dest = len(others)
            others.insert(dest, updated)
            project["tasks"] = others
        else:
            project["tasks"] = [
                updated if task["id"] == task_id else task for task in project["tasks"]
            ]
        save_payload(payload)

    return jsonify(public_task(updated))


@app.delete("/api/tasks/<task_id>")
def delete_task(task_id: str):
    with _lock:
        payload = load_payload()
        project, current = find_task_location(payload, task_id)
        if project is None or current is None:
            raise ApiError("タスクが見つかりません", 404)

        remaining = []
        for task in project["tasks"]:
            if task["id"] == task_id:
                continue
            deps = [dep for dep in parse_dependencies(task["dependencies"]) if dep != task_id]
            task = dict(task)
            task["dependencies"] = join_dependencies(deps)
            remaining.append(task)
        project["tasks"] = remaining
        drop_effort_for_tasks(payload, {task_id})
        save_payload(payload)

    return ("", 204)


@app.post("/api/days-off")
def create_day_off():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ApiError("JSON オブジェクトを送信してください")

    requested_id = str(body.get("id") or "").strip()
    if requested_id and not ID_RE.fullmatch(requested_id):
        raise ApiError("id は英数字、ハイフン、アンダースコアのみ使えます")

    with _lock:
        payload = load_payload()
        project_id = resolve_project_id(payload, body.get("project_id"))
        project = find_project(payload, project_id)
        assert project is not None
        if "days_off" not in project or not isinstance(project["days_off"], list):
            project["days_off"] = []
        existing_ids = all_entity_ids(payload)

        if requested_id:
            if requested_id in existing_ids:
                raise ApiError("同じ id が既にあります", 409)
            item_id = requested_id
        else:
            seed_name = str(body.get("name") or body.get("kind") or "leave")
            prefix = str(body.get("kind") or "leave").strip().lower()
            if prefix not in ("leave", "holiday"):
                prefix = "leave"
            item_id = slug_id(seed_name, prefix)
            while item_id in existing_ids:
                item_id = slug_id(seed_name, prefix)

        item = normalize_day_off(body, item_id=item_id)
        project["days_off"].append(item)
        save_payload(payload)

    return jsonify(public_day_off(item)), 201


@app.patch("/api/days-off/<item_id>")
def update_day_off(item_id: str):
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ApiError("JSON オブジェクトを送信してください")
    if "id" in body and str(body["id"]) != item_id:
        raise ApiError("id は変更できません")

    with _lock:
        payload = load_payload()
        project, current = find_day_off_location(payload, item_id)
        if project is None or current is None:
            raise ApiError("休暇・休日が見つかりません", 404)

        merged = dict(current)
        for field in ("kind", "name", "start", "end"):
            if field in body:
                merged[field] = body[field]
        updated = normalize_day_off(merged, item_id=item_id)
        project["days_off"] = [
            updated if item["id"] == item_id else item for item in project.get("days_off", [])
        ]
        save_payload(payload)

    return jsonify(public_day_off(updated))


@app.delete("/api/days-off/<item_id>")
def delete_day_off(item_id: str):
    with _lock:
        payload = load_payload()
        project, current = find_day_off_location(payload, item_id)
        if project is None or current is None:
            raise ApiError("休暇・休日が見つかりません", 404)
        project["days_off"] = [
            item for item in project.get("days_off", []) if item["id"] != item_id
        ]
        save_payload(payload)

    return ("", 204)


@app.get("/api/effort")
def list_effort():
    from_raw = request.args.get("from")
    to_raw = request.args.get("to")
    from_date = parse_date(from_raw, "from") if from_raw else None
    to_date = parse_date(to_raw, "to") if to_raw else None
    if from_date and to_date and to_date < from_date:
        raise ApiError("to は from 以降の日付にしてください")
    with _lock:
        payload = load_payload()
        me = session_user_from(payload)
        body = effort_board_payload(payload, from_date, to_date, me)
    return jsonify(body)


@app.post("/api/effort")
def create_effort():
    body = require_json_object()
    if "date" not in body or "task_id" not in body:
        raise ApiError("date と task_id は必須です")
    with _lock:
        payload = load_payload()
        me = session_user_from(payload)
        if me is None:
            raise ApiError("ログインしてください", 401)
        row = upsert_effort_row(payload, body, None, me["id"])
        save_payload(payload)
    if row.get("deleted"):
        return jsonify({"deleted": True, "id": row.get("id")})
    return jsonify(public_effort(row)), 201


@app.patch("/api/effort/<effort_id>")
def update_effort(effort_id: str):
    body = require_json_object()
    if "id" in body and str(body["id"]) != effort_id:
        raise ApiError("id は変更できません")
    with _lock:
        payload = load_payload()
        me = session_user_from(payload)
        if me is None:
            raise ApiError("ログインしてください", 401)
        current = find_effort(payload, effort_id)
        if current is None:
            raise ApiError("工数記録が見つかりません", 404)
        if str(current.get("user_id") or "") != me["id"]:
            raise ApiError("他人の日次記録は変更できません")
        row = upsert_effort_row(payload, body, current, me["id"])
        save_payload(payload)
    if row.get("deleted"):
        return jsonify({"deleted": True, "id": effort_id})
    return jsonify(public_effort(row))


@app.delete("/api/effort/<effort_id>")
def delete_effort(effort_id: str):
    with _lock:
        payload = load_payload()
        me = session_user_from(payload)
        if me is None:
            raise ApiError("ログインしてください", 401)
        current = find_effort(payload, effort_id)
        if current is None:
            raise ApiError("工数記録が見つかりません", 404)
        if str(current.get("user_id") or "") != me["id"]:
            raise ApiError("他人の日次記録は変更できません")
        payload["effort"] = [row for row in payload["effort"] if row["id"] != effort_id]
        save_payload(payload)
    return ("", 204)


@app.post("/api/effort-pins")
def create_effort_pin():
    body = require_json_object()
    month = parse_month(body.get("month"))
    task_id = str(body.get("task_id") or "").strip()
    if not task_id:
        raise ApiError("task_id は必須です")
    with _lock:
        payload = load_payload()
        me = session_user_from(payload)
        if me is None:
            raise ApiError("ログインしてください", 401)
        if task_id not in effort_target_ids(payload):
            raise ApiError("タスクが見つかりません", 404)
        user_id = resolve_pin_user_id(payload, body, me)
        pins = payload.setdefault("effort_pins", [])
        if not any(
            pin["month"] == month
            and pin["task_id"] == task_id
            and str(pin.get("user_id") or "") == user_id
            for pin in pins
        ):
            pins.append({"month": month, "task_id": task_id, "user_id": user_id})
        save_payload(payload)
    return jsonify(public_effort_pin({"month": month, "task_id": task_id, "user_id": user_id})), 201


@app.delete("/api/effort-pins")
def delete_effort_pin():
    body = require_json_object()
    month = parse_month(body.get("month"))
    task_id = str(body.get("task_id") or "").strip()
    if not task_id:
        raise ApiError("task_id は必須です")
    with _lock:
        payload = load_payload()
        me = session_user_from(payload)
        if me is None:
            raise ApiError("ログインしてください", 401)
        user_id = resolve_pin_user_id(payload, body, me)
        before = len(payload.get("effort_pins") or [])
        payload["effort_pins"] = [
            pin
            for pin in payload.get("effort_pins") or []
            if not (
                pin["month"] == month
                and pin["task_id"] == task_id
                and str(pin.get("user_id") or "") == user_id
            )
        ]
        if len(payload["effort_pins"]) == before:
            raise ApiError("ピンが見つかりません", 404)
        save_payload(payload)
    return ("", 204)


@app.post("/api/effort-routines")
def create_effort_routine():
    body = require_json_object()
    name = parse_name(body.get("name"))
    with _lock:
        payload = load_payload()
        used = all_entity_ids(payload) | all_effort_ids(payload)
        item_id = unique_entity_id(name, "routine", used)
        item = {"id": item_id, "name": name}
        payload.setdefault("effort_routines", []).append(item)
        save_payload(payload)
    return jsonify(public_effort_routine(item)), 201


@app.patch("/api/effort-routines/<routine_id>")
def update_effort_routine(routine_id: str):
    body = require_json_object()
    name = parse_name(body.get("name"))
    with _lock:
        payload = load_payload()
        item = next(
            (row for row in payload.get("effort_routines") or [] if row["id"] == routine_id),
            None,
        )
        if item is None:
            raise ApiError("定型が見つかりません", 404)
        item["name"] = name
        save_payload(payload)
    return jsonify(public_effort_routine(item))


@app.post("/api/effort-project-plans")
def upsert_effort_project_plan():
    body = require_json_object()
    project_id = str(body.get("project_id") or "").strip()
    if not project_id:
        raise ApiError("project_id は必須です")
    month = parse_month(body.get("month"))
    hours = parse_month_plan_hours(body.get("hours"), "hours") if "hours" in body else None
    with _lock:
        payload = load_payload()
        if project_id not in known_plan_project_ids(payload):
            raise ApiError("プロジェクトが見つかりません", 404)
        plans = payload.setdefault("effort_project_plans", [])
        payload["effort_project_plans"] = [
            row
            for row in plans
            if not (row["month"] == month and row["project_id"] == project_id)
        ]
        if hours is None:
            save_payload(payload)
            return jsonify({"deleted": True, "project_id": project_id, "month": month})
        row = {"project_id": project_id, "month": month, "hours": hours}
        payload["effort_project_plans"].append(row)
        save_payload(payload)
    return jsonify(public_effort_project_plan(row)), 201


@app.post("/api/effort-user-plans")
def upsert_effort_user_plan():
    body = require_json_object()
    project_id = str(body.get("project_id") or "").strip()
    if not project_id:
        raise ApiError("project_id は必須です")
    user_id = str(body.get("user_id") or "").strip()
    if not user_id:
        raise ApiError("user_id は必須です")
    month = parse_month(body.get("month"))
    hours = parse_month_plan_hours(body.get("hours"), "hours") if "hours" in body else None
    with _lock:
        payload = load_payload()
        if project_id not in known_user_plan_project_ids(payload):
            raise ApiError("プロジェクトが見つかりません", 404)
        user = find_user(payload, user_id)
        if user is None:
            raise ApiError("ユーザーが見つかりません", 404)
        if not user.get("active", True):
            raise ApiError("停止中の人には割り当てられません。")
        plans = payload.setdefault("effort_user_plans", [])
        payload["effort_user_plans"] = [
            row
            for row in plans
            if not (
                row["project_id"] == project_id
                and row["user_id"] == user_id
                and row["month"] == month
            )
        ]
        if hours is None:
            save_payload(payload)
            return jsonify(
                {
                    "deleted": True,
                    "project_id": project_id,
                    "user_id": user_id,
                    "month": month,
                }
            )
        row = {
            "project_id": project_id,
            "user_id": user_id,
            "month": month,
            "hours": hours,
        }
        payload["effort_user_plans"].append(row)
        save_payload(payload)
    return jsonify(public_effort_user_plan(row)), 201


@app.get("/api/users")
def list_users():
    with _lock:
        payload = load_payload()
    month = date.today().strftime("%Y-%m")
    return jsonify(
        {
            "users": [
                public_user(user, user_month_hours(payload, user["id"], month))
                for user in payload.get("users") or []
            ]
        }
    )


@app.get("/api/project-assignments")
def list_project_assignments():
    with _lock:
        payload = load_payload()
    return jsonify(
        {
            "assignments": [
                public_project_assignment(row)
                for row in payload.get("project_assignments") or []
            ]
        }
    )


@app.put("/api/project-assignments")
def put_project_assignment():
    body = require_json_object()
    assigned = body.get("assigned")
    if not isinstance(assigned, bool):
        raise ApiError("assigned は true または false です")
    month = parse_month(body.get("month"))
    with _lock:
        payload = load_payload()
        project = find_project(payload, str(body.get("project_id") or "").strip())
        if project is None:
            raise ApiError("プロジェクトが見つかりません", 404)
        user = find_user(payload, str(body.get("user_id") or "").strip())
        if user is None:
            raise ApiError("ユーザーが見つかりません", 404)
        if not user.get("active", True):
            raise ApiError("停止中の人には割り当てられません。")
        if project.get("closed") is True:
            raise ApiError("完了した案件には割り当てられません。")
        rows = [
            row
            for row in payload.get("project_assignments") or []
            if not (
                row.get("project_id") == project["id"]
                and row.get("user_id") == user["id"]
                and row.get("month") == month
            )
        ]
        if assigned:
            rows.append({"project_id": project["id"], "user_id": user["id"], "month": month})
        payload["project_assignments"] = rows
        save_payload(payload)
    return jsonify(
        {"assignments": [public_project_assignment(row) for row in rows]}
    )


@app.post("/api/users")
def create_user():
    body = require_json_object()
    if "password" in body or "password_hash" in body:
        raise ApiError("パスワードは扱えません")
    login = parse_login(body.get("login"))
    name = parse_name(body.get("name"), "表示名")
    with _lock:
        payload = load_payload()
        if find_user_by_login(payload, login) is not None:
            raise ApiError("このログイン ID は使えません。")
        user = {
            "id": unique_user_id(payload, login),
            "login": login,
            "name": name,
            "active": True,
        }
        payload.setdefault("users", []).append(user)
        payload["version"] = 2
        save_payload(payload)
    return jsonify(public_user(user)), 201


@app.patch("/api/users/<user_id>")
def update_user(user_id: str):
    body = require_json_object()
    if "id" in body and str(body["id"]) != user_id:
        raise ApiError("id は変更できません")
    if "login" in body:
        raise ApiError("ログイン ID は変更できません")
    if "role" in body:
        raise ApiError("role は扱えません")
    if "password" in body or "password_hash" in body:
        raise ApiError("パスワードは扱えません")
    with _lock:
        payload = load_payload()
        user = find_user(payload, user_id)
        if user is None:
            raise ApiError("ユーザーが見つかりません", 404)
        if "name" in body:
            user["name"] = parse_name(body.get("name"), "表示名")
        if "active" in body:
            active = body.get("active")
            if not isinstance(active, bool):
                raise ApiError("active は true または false です")
            if user.get("active", True) and not active:
                others = [
                    item
                    for item in active_users(payload)
                    if item.get("id") != user_id
                ]
                if not others:
                    raise ApiError("最後の人は停止できません。")
            user["active"] = active
        save_payload(payload)
    return jsonify(public_user(user))


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
