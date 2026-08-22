/* 削除の取り消し */

function clearUndo() {
  undoRestore = null;
  if (undoTimer) {
    window.clearTimeout(undoTimer);
    undoTimer = null;
  }
  undoBtn.hidden = true;
}

function offerUndo(message, restoreFn) {
  undoRestore = restoreFn;
  undoBtn.hidden = false;
  setStatus(message);
  if (undoTimer) {
    window.clearTimeout(undoTimer);
  }
  undoTimer = window.setTimeout(function () {
    clearUndo();
  }, UNDO_MS);
}

function restoreDeletedTask(snapshot, index, projectId) {
  return api("/api/tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(Object.assign({}, snapshot, {
      project_id: projectId,
      index: index
    }))
  }).then(function () {
    return loadTasks(isSpacer(snapshot) ? "空行を元に戻しました。" : "タスクを元に戻しました。", {
      focusId: snapshot.id
    });
  });
}

function restoreDeletedProject(id, name, snapshotTasks, snapshotDaysOff) {
  snapshotDaysOff = snapshotDaysOff || [];
  return api("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: id, name: name })
  }).then(function () {
    var chain = Promise.resolve();
    snapshotTasks.forEach(function (task, index) {
      chain = chain.then(function () {
        return api("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.assign({}, task, {
            project_id: id,
            index: index
          }))
        });
      });
    });
    snapshotDaysOff.forEach(function (item) {
      chain = chain.then(function () {
        return api("/api/days-off", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.assign({}, item, {
            project_id: id
          }))
        });
      });
    });
    return chain;
  }).then(function () {
    currentProjectId = id;
    persistProjectId();
    if (isDashboard()) {
      navigate(projectPath(id));
      return;
    }
    history.replaceState({}, "", projectPath(id));
    return loadApp("プロジェクトを元に戻しました。");
  });
}
