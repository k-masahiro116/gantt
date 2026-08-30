/* URL と画面遷移 */

function parseRoute() {
  var path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/effort") {
    return { page: "effort", view: null, userId: null };
  }
  var effortUser = path.match(/^\/effort\/([^/]+)$/);
  if (effortUser) {
    return { page: "effort", view: null, userId: decodeURIComponent(effortUser[1]) };
  }
  if (path === "/users") {
    return { page: "users", view: "list" };
  }
  if (path === "/users/assignments") {
    return { page: "users", view: "assignments" };
  }
  if (path === "/projects") {
    return { page: "projects", view: null };
  }
  var calendar = path.match(/^\/project\/([^/]+)\/calendar$/);
  if (calendar) {
    return { page: "gantt", view: "calendar", projectId: decodeURIComponent(calendar[1]) };
  }
  var tasksView = path.match(/^\/project\/([^/]+)\/tasks$/);
  if (tasksView) {
    return { page: "gantt", view: "tasks", projectId: decodeURIComponent(tasksView[1]) };
  }
  var projectEffort = path.match(/^\/project\/([^/]+)\/effort$/);
  if (projectEffort) {
    return { page: "gantt", view: "effort", projectId: decodeURIComponent(projectEffort[1]) };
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

function effortPath(userId) {
  var me = typeof currentUserId !== "undefined" ? currentUserId : "";
  if (!userId || userId === me) {
    return "/effort";
  }
  return "/effort/" + encodeURIComponent(userId);
}

function projectPath(projectId, view) {
  var base = "/project/" + encodeURIComponent(projectId);
  if (view === "calendar") {
    return base + "/calendar";
  }
  if (view === "tasks") {
    return base + "/tasks";
  }
  if (view === "effort") {
    return base + "/effort";
  }
  return base;
}

function navigate(path) {
  var prev = parseRoute();
  var normalized = String(path || "").replace(/\/+$/, "") || "/";
  if ((window.location.pathname.replace(/\/+$/, "") || "/") === normalized) {
    if (prev.page === "users") {
      syncUsersView();
      syncAppNav();
      return;
    }
    boot();
    return;
  }
  history.pushState({}, "", path);
  var next = parseRoute();
  if (prev.page === "users" && next.page === "users") {
    syncUsersView();
    syncAppNav();
    return;
  }
  if (
    prev.page === "gantt" &&
    next.page === "gantt" &&
    prev.projectId === next.projectId &&
    currentProjectId === next.projectId
  ) {
    closeCalendarDialog();
    renderWorkspace();
    syncAppNav();
    var labels = { calendar: "カレンダー", tasks: "タスク", effort: "工数", gantt: "ガント" };
    setStatus((labels[next.view] || "ガント") + "表示に切り替えました。");
    return;
  }
  boot();
}

function updateGanttHeading() {
  var project = currentProject();
  document.title = project ? project.name + " — プロジェクト管理" : "プロジェクト管理";
}

function navProjectId() {
  if (currentProjectId && projects.some(function (project) {
    return project.id === currentProjectId;
  })) {
    return currentProjectId;
  }
  if (!projects.length) {
    return currentProjectId || "";
  }
  return firstOpenProjectId();
}

function adoptCurrentProjectId() {
  if (!projects.length) {
    currentProjectId = "";
    persistProjectId();
    return;
  }
  if (projects.some(function (project) {
    return project.id === currentProjectId;
  })) {
    return;
  }
  currentProjectId = firstOpenProjectId();
  persistProjectId();
}

function syncAppNav() {
  var route = parseRoute();
  var projectId = navProjectId();
  document.querySelectorAll("[data-nav-page]").forEach(function (link) {
    var page = link.dataset.navPage;
    var isCurrent = page === route.page || (page === "gantt" && route.page === "projects");
    if (isCurrent) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
    if (page === "dashboard") {
      link.setAttribute("href", "/");
      link.removeAttribute("aria-disabled");
      link.removeAttribute("tabindex");
      return;
    }
    if (page === "effort") {
      link.setAttribute("href", isCurrent ? window.location.pathname : "/effort");
      link.removeAttribute("aria-disabled");
      link.removeAttribute("tabindex");
      return;
    }
    if (page === "users") {
      link.setAttribute("href", isCurrent ? window.location.pathname : "/users");
      link.removeAttribute("aria-disabled");
      link.removeAttribute("tabindex");
      return;
    }
    if (isCurrent) {
      link.setAttribute("href", window.location.pathname);
      link.removeAttribute("aria-disabled");
      link.removeAttribute("tabindex");
      return;
    }
    if (!projectId) {
      link.setAttribute("href", "#");
      link.setAttribute("aria-disabled", "true");
      link.setAttribute("tabindex", "-1");
      return;
    }
    link.setAttribute("href", projectPath(projectId));
    link.removeAttribute("aria-disabled");
    link.removeAttribute("tabindex");
  });
}

function ensureNavProjects() {
  if (projects.length) {
    adoptCurrentProjectId();
    syncAppNav();
    return Promise.resolve();
  }
  return api("/api/projects")
    .then(function (data) {
      projects = Array.isArray(data.projects) ? data.projects : [];
      adoptCurrentProjectId();
      syncAppNav();
    })
    .catch(function () {
      syncAppNav();
    });
}
