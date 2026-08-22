from __future__ import annotations

import json
import re
import shutil
import threading
import uuid
from datetime import date, datetime
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

ROOT = Path(__file__).resolve().parent
DATA_PATH = ROOT / "data" / "tasks.json"
EXAMPLE_PATH = ROOT / "data" / "tasks.example.json"
BACKUP_DIR = ROOT / "data" / "backups"
BACKUP_KEEP = 10
STATIC_DIR = ROOT / "static"

app = Flask(__name__, static_folder=str(STATIC_DIR), static_url_path="/static")
_lock = threading.Lock()

ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")
DEFAULT_PROJECT_ID = "site-launch"
DEFAULT_PROJECT_NAME = "サイト公開プロジェクト"
NAME_MAX_LEN = 80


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


def is_spacer(task: dict) -> bool:
    return task.get("row_type", "task") == "spacer"


def real_tasks(tasks: list[dict]) -> list[dict]:
    return [task for task in tasks if not is_spacer(task)]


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
    return {
        "id": task["id"],
        "name": task["name"],
        "start": task["start"],
        "end": task["end"],
        "progress": task["progress"],
        "dependencies": task["dependencies"],
        "row_type": task.get("row_type", "task"),
    }


def public_project(project: dict) -> dict:
    tasks = project.get("tasks") if isinstance(project.get("tasks"), list) else []
    return {
        "id": project["id"],
        "name": project["name"],
        "task_count": len(tasks),
    }


def all_task_ids(payload: dict) -> set[str]:
    ids: set[str] = set()
    for project in payload["projects"]:
        for task in project.get("tasks", []):
            ids.add(task["id"])
    return ids


def find_project(payload: dict, project_id: str) -> dict | None:
    return next((project for project in payload["projects"] if project["id"] == project_id), None)


def find_task_location(payload: dict, task_id: str) -> tuple[dict | None, dict | None]:
    for project in payload["projects"]:
        for task in project.get("tasks", []):
            if task["id"] == task_id:
                return project, task
    return None, None


def normalize_payload(payload: dict) -> dict:
    if isinstance(payload.get("projects"), list):
        projects = []
        seen_ids: set[str] = set()
        for raw in payload["projects"]:
            if not isinstance(raw, dict):
                continue
            project_id = str(raw.get("id") or "").strip()
            name = str(raw.get("name") or "").strip() or "無題のプロジェクト"
            tasks = raw.get("tasks") if isinstance(raw.get("tasks"), list) else []
            if not project_id or not ID_RE.fullmatch(project_id):
                project_id = slug_id(name, "project")
            while project_id in seen_ids:
                project_id = slug_id(name, "project")
            seen_ids.add(project_id)
            projects.append({"id": project_id, "name": name, "tasks": tasks})
        return {"projects": projects}

    tasks = payload.get("tasks") if isinstance(payload.get("tasks"), list) else []
    return {
        "projects": [
            {
                "id": DEFAULT_PROJECT_ID,
                "name": DEFAULT_PROJECT_NAME,
                "tasks": tasks,
            }
        ]
    }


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


def load_payload() -> dict:
    seed_data_file()
    if not DATA_PATH.exists():
        return {"projects": []}
    with DATA_PATH.open(encoding="utf-8") as handle:
        payload = json.load(handle)
    if not isinstance(payload, dict):
        raise ApiError("tasks.json の形式が正しくありません", 500)
    return normalize_payload(payload)


def save_payload(payload: dict) -> None:
    DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    rotate_backup()
    tmp_path = DATA_PATH.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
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
    known_ids = {task["id"] for task in real_tasks(tasks)}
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
    }


@app.errorhandler(ApiError)
def handle_api_error(error: ApiError):
    return jsonify({"error": error.message}), error.status


@app.get("/")
def dashboard_page():
    return send_from_directory(STATIC_DIR, "index.html")


@app.get("/project/<project_id>")
def project_page(project_id: str):
    return send_from_directory(STATIC_DIR, "index.html")


@app.get("/project/<project_id>/calendar")
def project_calendar_page(project_id: str):
    return send_from_directory(STATIC_DIR, "index.html")


@app.get("/project/<project_id>/tasks")
def project_tasks_page(project_id: str):
    return send_from_directory(STATIC_DIR, "index.html")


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
            if requested_id in existing_ids:
                raise ApiError("同じ id のプロジェクトが既にあります", 409)
            project_id = requested_id
        else:
            project_id = slug_id(name, "project")
            while project_id in existing_ids:
                project_id = slug_id(name, "project")
        project = {"id": project_id, "name": name, "tasks": []}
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
        save_payload(payload)

    return jsonify(public_project(project))


@app.delete("/api/projects/<project_id>")
def delete_project(project_id: str):
    with _lock:
        payload = load_payload()
        project = find_project(payload, project_id)
        if project is None:
            raise ApiError("プロジェクトが見つかりません", 404)
        payload["projects"] = [item for item in payload["projects"] if item["id"] != project_id]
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
    return jsonify(
        {
            "project_id": project_id,
            "tasks": [public_task(task) for task in tasks],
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
        existing_ids = all_task_ids(payload)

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
        for field in ("name", "start", "end", "progress", "dependencies", "row_type"):
            if field in body:
                merged[field] = body[field]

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
        save_payload(payload)

    return ("", 204)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
