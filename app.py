from __future__ import annotations

import json
import re
import shutil
import threading
import uuid
from datetime import date, datetime
from pathlib import Path

from flask import Flask, jsonify, render_template, request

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
    return {
        "id": task["id"],
        "name": task["name"],
        "start": task["start"],
        "end": task["end"],
        "progress": task["progress"],
        "dependencies": task["dependencies"],
        "row_type": task.get("row_type", "task"),
    }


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
    }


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
    return ids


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


def normalize_payload(payload: dict) -> dict:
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
                {"id": project_id, "name": name, "tasks": tasks, "days_off": days_off}
            )
        return {"projects": projects}

    tasks, days_off = migrate_project_rows(payload, used_ids)
    return {
        "projects": [
            {
                "id": DEFAULT_PROJECT_ID,
                "name": DEFAULT_PROJECT_NAME,
                "tasks": tasks,
                "days_off": days_off,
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
        return {"projects": []}
    with DATA_PATH.open(encoding="utf-8") as handle:
        payload = json.load(handle)
    if not isinstance(payload, dict):
        raise ApiError("tasks.json の形式が正しくありません", 500)
    should_persist = has_legacy_off_tasks(payload)
    normalized = normalize_payload(payload)
    if should_persist:
        save_payload(normalized)
    return normalized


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
    }


@app.errorhandler(ApiError)
def handle_api_error(error: ApiError):
    return jsonify({"error": error.message}), error.status


def spa_page():
    return render_template("index.html")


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
        project = {"id": project_id, "name": name, "tasks": [], "days_off": []}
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


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
