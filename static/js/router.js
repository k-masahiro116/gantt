/* URL と画面遷移 */

function parseRoute() {
  var path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/effort") {
    return { page: "effort", view: null };
  }
  var calendar = path.match(/^\/project\/([^/]+)\/calendar$/);
  if (calendar) {
    return { page: "gantt", view: "calendar", projectId: decodeURIComponent(calendar[1]) };
  }
  var tasksView = path.match(/^\/project\/([^/]+)\/tasks$/);
  if (tasksView) {
    return { page: "gantt", view: "tasks", projectId: decodeURIComponent(tasksView[1]) };
  }
  var match = path.match(/^\/project\/([^/]+)$/);
  if (match) {
    return { page: "gantt", view: "gantt", projectId: decodeURIComponent(match[1]) };
  }
  return { page: "dashboard", view: null };
}

function isDashboard() {
  return parseRoute().page === "dashboard";
}

function currentWorkspaceView() {
  return parseRoute().view || "gantt";
}

function projectPath(projectId, view) {
  var base = "/project/" + encodeURIComponent(projectId);
  if (view === "calendar") {
    return base + "/calendar";
  }
  if (view === "tasks") {
    return base + "/tasks";
  }
  return base;
}

function navigate(path) {
  var prev = parseRoute();
  var normalized = String(path || "").replace(/\/+$/, "") || "/";
  if ((window.location.pathname.replace(/\/+$/, "") || "/") === normalized) {
    boot();
    return;
  }
  history.pushState({}, "", path);
  var next = parseRoute();
  if (
    prev.page === "gantt" &&
    next.page === "gantt" &&
    prev.projectId === next.projectId &&
    currentProjectId === next.projectId
  ) {
    closeCalendarDialog();
    renderWorkspace();
    var labels = { calendar: "カレンダー", tasks: "タスク", gantt: "ガント" };
    setStatus((labels[next.view] || "ガント") + "表示に切り替えました。");
    return;
  }
  boot();
}

function updateGanttHeading() {
  var project = currentProject();
  if (ganttProjectName) {
    ganttProjectName.textContent = "プロジェクト管理";
  }
  document.title = project ? project.name + " — プロジェクト管理" : "プロジェクト管理";
}
