/* 起動とイベント結線 */

function boot() {
  var route = parseRoute();
  pageDashboard.hidden = route.page !== "dashboard";
  pageEffort.hidden = route.page !== "effort";
  if (pageUsers) {
    pageUsers.hidden = route.page !== "users";
  }
  if (pageProjects) {
    pageProjects.hidden = route.page !== "projects";
  }
  pageGantt.hidden = route.page !== "gantt";
  closeProjectMenu();
  closeGutterInsertMenu();
  closeCalendarDialog();
  closeEffortDialogs();
  if (typeof closeUsersModal === "function") {
    closeUsersModal();
  }
  syncAppNav();
  var loading;
  if (route.page === "dashboard") {
    document.title = "ダッシュボード";
    closeTaskModal();
    hideTaskPopup();
    loading = loadDashboard();
  } else if (route.page === "effort") {
    document.title = "工数管理";
    closeTaskModal();
    hideTaskPopup();
    loading = loadEffort();
  } else if (route.page === "users") {
    document.title = "ユーザー";
    closeTaskModal();
    hideTaskPopup();
    loading = loadUsers();
  } else if (route.page === "projects") {
    document.title = "一覧";
    closeTaskModal();
    hideTaskPopup();
    loading = loadProjectList();
  } else {
    applyWorkspaceView();
    restoreWorkspacePanes();
    loadingElement.hidden = false;
    chartElement.setAttribute("aria-busy", "true");
    var hints = {
      calendar: "日付を押すとその日の予定を確認できます。休暇・休日も日付から追加できます。",
      tasks: "一覧から編集・並び替え・削除ができます。",
      effort: "計画はクリックしてその場で直します。実績は見るだけです。",
      gantt: "タスクバーをドラッグして日程を変えられます。クリックすると詳細が開きます。"
    };
    loading = loadApp(hints[currentWorkspaceView()] || hints.gantt).catch(function (error) {
      console.error(error);
      loadingElement.hidden = true;
      setStatus("タスクを読み込めませんでした。サーバーが起動しているか確認してください。", "error");
    });
  }
  return Promise.resolve(loading).then(function () {
    return ensureNavProjects();
  });
}

viewButtons.forEach(function (button) {
  button.addEventListener("click", function () {
    var saved = captureScrollLeft();
    currentViewMode = button.dataset.viewMode;
    viewButtons.forEach(function (item) {
      item.setAttribute("aria-pressed", String(item === button));
    });
    if (ganttInstance) {
      ganttInstance.change_view_mode(currentViewMode, false);
      applyMonthDisplayRange(ganttInstance);
      freezeGanttAnimations();
      applyScrollLeft(saved);
    }
    var labels = { Day: "日", Week: "週", Month: "月" };
    setStatus((labels[currentViewMode] || currentViewMode) + "表示に切り替えました。");
  });
});

scrollTodayBtn.addEventListener("click", function () {
  scrollGanttToToday();
});

workspaceViewButtons.forEach(function (button) {
  button.addEventListener("click", function () {
    if (!currentProjectId) {
      return;
    }
    navigate(projectPath(currentProjectId, button.dataset.workspaceView));
  });
});

if (timelineToggle) {
  timelineToggle.addEventListener("click", function () {
    var open = !isTimelineOpen();
    if (open && typeof closePersonAllocForTimeline === "function") {
      closePersonAllocForTimeline();
    }
    applyTimelinePane(open);
    persistTimelineOpen(open);
  });
}

if (timelineStream) {
  timelineStream.addEventListener("click", function (event) {
    var item = event.target.closest(".tl-item");
    if (!item) {
      return;
    }
    var task = tasks.find(function (entry) {
      return entry.id === item.dataset.id;
    });
    if (!task || isSpacer(task)) {
      return;
    }
    showTaskPopup(task, event);
    event.stopPropagation();
  });
}

document.getElementById("cal-prev").addEventListener("click", function () {
  ensureCalendarMonth();
  calMonth -= 1;
  if (calMonth < 1) {
    calMonth = 12;
    calYear -= 1;
  }
  renderCalendar(calYear, calMonth);
});

document.getElementById("cal-next").addEventListener("click", function () {
  ensureCalendarMonth();
  calMonth += 1;
  if (calMonth > 12) {
    calMonth = 1;
    calYear += 1;
  }
  renderCalendar(calYear, calMonth);
});

document.getElementById("cal-today").addEventListener("click", function () {
  goCalendarToday();
});

document.getElementById("cal-dialog-close").addEventListener("click", function () {
  closeCalendarDialog();
});

if (calAddLeaveBtn) {
  calAddLeaveBtn.addEventListener("click", function () {
    if (!calDialogDate) {
      return;
    }
    startAddOff("leave", calDialogDate);
  });
}

if (calAddHolidayBtn) {
  calAddHolidayBtn.addEventListener("click", function () {
    if (!calDialogDate) {
      return;
    }
    startAddOff("holiday", calDialogDate);
  });
}

calOverlay.addEventListener("click", function (event) {
  if (event.target === calOverlay) {
    closeCalendarDialog();
  }
});

document.addEventListener("keydown", function (event) {
  if (event.key === "Escape") {
    if (calOverlay.classList.contains("is-open")) {
      closeCalendarDialog();
    }
    closeEffortDialogs();
    if (typeof closeUsersModal === "function") {
      closeUsersModal();
    }
    hideTaskPopup();
    closeGutterInsertMenu();
  }
});

document.getElementById("task-progress").addEventListener("input", function () {
  syncStatusPreview();
});

form.addEventListener("submit", function (event) {
  event.preventDefault();
  if (!requireProject()) {
    return;
  }
  confirmDependencies();
  var rowType = taskRowType ? taskRowType.value : "task";
  var editingId = document.getElementById("task-id").value;
  var existing = tasks.find(function (item) {
    return item.id === editingId;
  });
  var convertingSpacer = Boolean(existing && isSpacer(existing));
  if (rowType === "leave" || rowType === "holiday") {
    var offPayload = {
      kind: rowType,
      name: document.getElementById("task-name").value.trim(),
      start: document.getElementById("task-start").value,
      end: document.getElementById("task-end").value
    };
    var offRequest = editingOffId
      ? api("/api/days-off/" + encodeURIComponent(editingOffId), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(offPayload)
        })
      : api("/api/days-off", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.assign({ project_id: currentProjectId }, offPayload))
        });
    offRequest
      .then(function () {
        var label = offKindLabel(rowType);
        var wasEditing = Boolean(editingOffId);
        closeTaskModal();
        editingOffId = null;
        return loadTasks(wasEditing ? label + "を更新しました。" : label + "を追加しました。");
      })
      .catch(function (error) {
        console.error(error);
        setStatus("保存に失敗しました: " + error.message, "error");
      });
    return;
  }
  var payload;
  payload = {
    name: document.getElementById("task-name").value.trim(),
    start: document.getElementById("task-start").value,
    end: document.getElementById("task-end").value,
    progress: Number(document.getElementById("task-progress").value),
    dependencies: selectedDependencies(),
    assignee: document.getElementById("task-assignee").value.trim(),
    color: selectedTaskColor()
  };
  if (convertingSpacer) {
    payload.row_type = "task";
  }
  var createBody = Object.assign({ project_id: currentProjectId }, payload);
  if (!editingId && pendingInsertIndex != null) {
    createBody.index = pendingInsertIndex;
  }
  var request = editingId
    ? api("/api/tasks/" + encodeURIComponent(editingId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })
    : api("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createBody)
      });

  request
    .then(function (saved) {
      closeTaskModal();
      return loadTasks(
        editingId && !convertingSpacer ? "タスクを更新しました。" : "タスクを追加しました。",
        { focusId: saved && saved.id }
      );
    })
    .catch(function (error) {
      console.error(error);
      setStatus("保存に失敗しました: " + error.message, "error");
    });
});

openAddModalBtn.addEventListener("click", function () {
  if (!requireProject()) {
    return;
  }
  hideTaskPopup();
  resetForm();
  openTaskModal();
});

projectSelect.addEventListener("change", function () {
  closeTaskModal();
  hideTaskPopup();
  closeProjectMenu();
  if (!projectSelect.value) {
    return;
  }
  navigate(projectPath(projectSelect.value, currentWorkspaceView()));
});

addProjectBtn.addEventListener("click", function () {
  closeProjectMenu();
  openProjectModal("add");
});

document.querySelectorAll(".dash-add-project").forEach(function (btn) {
  btn.addEventListener("click", function () {
    openProjectModal("add");
  });
});

projectMenuBtn.addEventListener("click", function (event) {
  event.stopPropagation();
  closeGutterInsertMenu();
  if (projectMenuPanel.hidden) {
    projectMenuPanel.hidden = false;
    projectMenuBtn.setAttribute("aria-expanded", "true");
  } else {
    closeProjectMenu();
  }
});

renameProjectBtn.addEventListener("click", function () {
  closeProjectMenu();
  var project = currentProject();
  if (!project) {
    setStatus("先にプロジェクトを追加してください。");
    return;
  }
  openProjectModal("rename", project);
});

if (duplicateProjectBtn) {
  duplicateProjectBtn.addEventListener("click", function () {
    closeProjectMenu();
    var project = currentProject();
    if (!project) {
      return;
    }
    setStatus("複製しています…", "busy");
    api("/api/projects/" + encodeURIComponent(project.id) + "/duplicate", { method: "POST" })
      .then(function (created) {
        setStatus("複製しました。");
        navigate(projectPath(created.id));
      })
      .catch(function (error) {
        console.error(error);
        setStatus("複製に失敗しました: " + error.message, "error");
      });
  });
}

if (exportCsvBtn) {
  exportCsvBtn.addEventListener("click", function () {
    closeProjectMenu();
    var project = currentProject();
    if (!project) {
      return;
    }
    setStatus("書き出しています…", "busy");
    downloadProjectCsv(project.id, project.name)
      .then(function () {
        setStatus("CSVを書き出しました。");
      })
      .catch(function (error) {
        console.error(error);
        setStatus("書き出しに失敗しました: " + error.message, "error");
      });
  });
}

deleteProjectBtn.addEventListener("click", function () {
  closeProjectMenu();
  var project = currentProject();
  if (!project) {
    return;
  }
  if (!window.confirm("プロジェクト「" + project.name + "」を削除しますか？配下のタスクもすべて削除されます。")) {
    return;
  }
  var snapshotId = project.id;
  var snapshotName = project.name;
  api("/api/tasks?project_id=" + encodeURIComponent(snapshotId))
    .then(function (data) {
      var snapshot = {
        tasks: (data && data.tasks) || [],
        daysOff: (data && data.days_off) || []
      };
      return api("/api/projects/" + encodeURIComponent(snapshotId), { method: "DELETE" }).then(function () {
        return snapshot;
      });
    })
    .then(function (snapshot) {
      closeTaskModal();
      return api("/api/projects").then(function (data) {
        projects = Array.isArray(data.projects) ? data.projects : [];
        if (!projects.length) {
          navigate("/");
          return;
        }
        currentProjectId = projects[0].id;
        persistProjectId();
        history.replaceState({}, "", projectPath(currentProjectId, currentWorkspaceView()));
        return loadApp().then(function () {
          offerUndo("プロジェクトを削除しました。", function () {
            return restoreDeletedProject(snapshotId, snapshotName, snapshot.tasks, snapshot.daysOff);
          });
        });
      });
    })
    .catch(function (error) {
      console.error(error);
      setStatus("削除に失敗しました: " + error.message, "error");
    });
});

projectForm.addEventListener("submit", function (event) {
  event.preventDefault();
  var name = projectNameInput.value.trim();
  var editingId = projectEditId.value;
  var request = editingId
    ? api("/api/projects/" + encodeURIComponent(editingId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name })
      })
    : api("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name })
      });
  request
    .then(function (project) {
      closeProjectModal();
      if (!editingId && project && project.id) {
        if (typeof isProjectsPage === "function" && isProjectsPage()) {
          return loadProjectList("プロジェクトを追加しました。");
        }
        navigate(projectPath(project.id));
        return;
      }
      if (typeof isProjectsPage === "function" && isProjectsPage()) {
        return loadProjectList("プロジェクト名を変更しました。");
      }
      if (isDashboard()) {
        return loadDashboard("プロジェクト名を変更しました。");
      }
      return loadApp("プロジェクト名を変更しました。");
    })
    .catch(function (error) {
      console.error(error);
      var text = "保存に失敗しました: " + error.message;
      if (typeof isProjectsPage === "function" && isProjectsPage()) {
        setProjectsStatus(text, "error");
      } else if (isDashboard()) {
        setDashStatus(text, "error");
      } else {
        setStatus(text, "error");
      }
    });
});

projectCancelBtn.addEventListener("click", function () {
  closeProjectModal();
});

projectModalCloseBtn.addEventListener("click", function () {
  closeProjectModal();
});

projectModal.addEventListener("click", function (event) {
  if (event.target === projectModal) {
    closeProjectModal();
  }
});

modalCloseBtn.addEventListener("click", function () {
  closeTaskModal();
});

cancelButton.addEventListener("click", function () {
  closeTaskModal();
});

taskModal.addEventListener("click", function (event) {
  if (event.target !== taskModal || suppressTaskModalBackdrop) {
    return;
  }
  closeTaskModal();
});

taskModal.addEventListener("close", function () {
  resetForm();
});

if (taskPopupEdit) {
  taskPopupEdit.addEventListener("click", function (event) {
    event.stopPropagation();
    startEditFromPopup(taskPopup.dataset.taskId);
  });
}

cdTrigger.addEventListener("click", function () {
  if (cdPanel.hidden) {
    openDepPanel();
  } else {
    closeDepPanel();
  }
});

document.addEventListener("click", function (event) {
  var nav = event.target.closest("a[data-nav]");
  if (nav && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    if (nav.getAttribute("aria-disabled") === "true" || nav.getAttribute("aria-current") === "page") {
      return;
    }
    var href = nav.getAttribute("href");
    if (!href || href === "#") {
      return;
    }
    navigate(href);
  }
  if (cdDropdown && !cdDropdown.contains(event.target)) {
    closeDepPanel();
  }
  if (!event.target.closest(".project-menu")) {
    closeProjectMenu();
  }
  if (
    !event.target.closest("#gutter-insert-menu") &&
    !event.target.closest(".insert-row-btn")
  ) {
    closeGutterInsertMenu();
  }
  if (taskPopup && !taskPopup.hidden && !taskPopup.contains(event.target)) {
    taskPopup.hidden = true;
  }
});

undoBtn.addEventListener("click", function () {
  var restore = undoRestore;
  clearUndo();
  if (!restore) {
    return;
  }
  setStatus("元に戻しています…", "busy");
  Promise.resolve(restore()).catch(function (error) {
    console.error(error);
    setStatus("元に戻せませんでした: " + error.message, "error");
  });
});

tableBody.addEventListener("click", function (event) {
  var button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }
  var taskId = button.dataset.id;
  var task = tasks.find(function (item) {
    return item.id === taskId;
  });
  if (!task) {
    return;
  }
  if (button.dataset.action === "edit") {
    startEdit(task);
    return;
  }
  if (button.dataset.action === "up") {
    moveTask(taskId, -1);
    return;
  }
  if (button.dataset.action === "down") {
    moveTask(taskId, 1);
    return;
  }
  if (button.dataset.action === "delete") {
    if (!window.confirm("「" + task.name + "」を削除しますか？")) {
      return;
    }
    var index = tasks.findIndex(function (item) {
      return item.id === taskId;
    });
    var snapshot = {
      id: task.id,
      name: task.name,
      start: task.start,
      end: task.end,
      progress: task.progress,
      dependencies: task.dependencies,
      row_type: task.row_type || "task"
    };
    var projectId = currentProjectId;
    api("/api/tasks/" + encodeURIComponent(taskId), { method: "DELETE" })
      .then(function () {
        closeTaskModal();
        return loadTasks("タスクを削除しました。").then(function () {
          offerUndo("タスクを削除しました。", function () {
            return restoreDeletedTask(snapshot, index, projectId);
          });
        });
      })
      .catch(function (error) {
        console.error(error);
        setStatus("削除に失敗しました: " + error.message, "error");
      });
  }
});

ganttGutter.addEventListener("click", function (event) {
  var insertBtn = event.target.closest("[data-insert-index]");
  if (insertBtn) {
    toggleGutterInsertMenu(insertBtn);
    return;
  }
  var removeBtn = event.target.closest("[data-remove-id]");
  if (!removeBtn) {
    return;
  }
  if (!window.confirm("空行を削除しますか？")) {
    return;
  }
  var spacerId = removeBtn.dataset.removeId;
  var spacer = tasks.find(function (item) {
    return item.id === spacerId;
  });
  var index = tasks.findIndex(function (item) {
    return item.id === spacerId;
  });
  var snapshot = spacer
    ? {
        id: spacer.id,
        name: "",
        start: spacer.start,
        end: spacer.end,
        progress: 0,
        dependencies: "",
        row_type: "spacer"
      }
    : null;
  var projectId = currentProjectId;
  api("/api/tasks/" + encodeURIComponent(spacerId), { method: "DELETE" })
    .then(function () {
      return loadTasks("空行を削除しました。").then(function () {
        if (!snapshot) {
          return;
        }
        offerUndo("空行を削除しました。", function () {
          return restoreDeletedTask(snapshot, index, projectId);
        });
      });
    })
    .catch(function (error) {
      console.error(error);
      setStatus("削除に失敗しました: " + error.message, "error");
    });
});

window.addEventListener("popstate", function () {
  boot();
});

boot();
