/* タスク読み込みと保存 */

function loadTasks(message, options) {
  options = options || {};
  if (!currentProjectId) {
    tasks = [];
    daysOff = [];
    renderTable();
    renderWorkspace(options);
    if (typeof maybeRefreshPersonAlloc === "function") {
      maybeRefreshPersonAlloc();
    }
    chartElement.setAttribute("aria-busy", "false");
    loadingElement.hidden = true;
    if (message) {
      setStatus(message);
    }
    return Promise.resolve();
  }
  return api("/api/tasks?project_id=" + encodeURIComponent(currentProjectId)).then(function (data) {
    if (!Array.isArray(data.tasks)) {
      throw new Error("tasks配列が見つかりません");
    }
    tasks = data.tasks.filter(function (task) {
      return !isOff(task);
    });
    daysOff = Array.isArray(data.days_off) ? data.days_off : [];
    fillDependencySelect(selectedId);
    if (selectedId) {
      var editing = tasks.find(function (task) {
        return task.id === selectedId;
      });
      if (editing) {
        setDependencySelection(editing.dependencies);
      } else {
        closeTaskModal();
        hideTaskPopup();
      }
    }
    renderTable();
    renderWorkspace(options);
    if (typeof maybeRefreshPersonAlloc === "function") {
      maybeRefreshPersonAlloc();
    }
    chartElement.setAttribute("aria-busy", "false");
    loadingElement.hidden = true;
    if (message) {
      setStatus(message);
    }
  });
}

function loadApp(message, options) {
  return api("/api/projects").then(function (data) {
    projects = Array.isArray(data.projects) ? data.projects : [];
    var route = parseRoute();
    if (route.page === "gantt") {
      if (!projects.some(function (project) { return project.id === route.projectId; })) {
        navigate("/");
        return;
      }
      currentProjectId = route.projectId;
      persistProjectId();
    }
    renderProjectSelect();
    return loadTasks(message, options);
  });
}

function patchTask(taskId, body, successMessage) {
  pendingPatches[taskId] = Object.assign({}, pendingPatches[taskId] || {}, body);
  setStatus("保存中…", "busy");
  if (patchTimers[taskId]) {
    window.clearTimeout(patchTimers[taskId]);
  }
  patchTimers[taskId] = window.setTimeout(function () {
    var payload = pendingPatches[taskId];
    delete pendingPatches[taskId];
    delete patchTimers[taskId];
    api("/api/tasks/" + encodeURIComponent(taskId), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function (updated) {
        tasks = tasks.map(function (task) {
          return task.id === updated.id ? updated : task;
        });
        renderTable();
        if (currentWorkspaceView() === "calendar") {
          renderCalendar(calYear, calMonth);
        }
        setStatus(successMessage);
      })
      .catch(function (error) {
        console.error(error);
        setStatus("保存に失敗しました: " + error.message, "error");
        return loadTasks();
      });
  }, PATCH_DEBOUNCE_MS);
}
