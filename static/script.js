var PROJECT_STORAGE_KEY = "gantt.projectId";
var TIMELINE_STORAGE_KEY = "gantt.timelineOpen";
var UNDO_MS = 15000;
var PATCH_DEBOUNCE_MS = 250;
var ganttInstance = null;
var tasks = [];
var projects = [];
var currentProjectId = window.localStorage.getItem(PROJECT_STORAGE_KEY) || "";
var selectedId = null;
var chartElement = document.getElementById("gantt-chart");
var loadingElement = document.getElementById("loading");
var statusElement = document.getElementById("status");
var undoBtn = document.getElementById("undo-btn");
var viewButtons = Array.prototype.slice.call(document.querySelectorAll("[data-view-mode]"));
var form = document.getElementById("task-form");
var formHeading = document.getElementById("form-heading");
var saveButton = document.getElementById("save-button");
var cancelButton = document.getElementById("cancel-button");
var tableBody = document.getElementById("task-table-body");
var tableWrap = document.getElementById("task-table-wrap");
var taskEmpty = document.getElementById("task-empty");
var currentViewMode = "Week";
var confirmedDepIds = [];
var cdDropdown = document.getElementById("cd-dropdown");
var cdTrigger = document.getElementById("cd-trigger");
var cdTriggerText = document.getElementById("cd-trigger-text");
var cdPanel = document.getElementById("cd-panel");
var cdList = document.getElementById("cd-list");
var cdResultBody = document.getElementById("cd-result-body");
var taskModal = document.getElementById("task-modal");
var openAddModalBtn = document.getElementById("open-add-modal");
var modalCloseBtn = document.getElementById("modal-close-btn");
var scrollTodayBtn = document.getElementById("scroll-today-btn");
var projectSelect = document.getElementById("project-select");
var addProjectBtn = document.getElementById("add-project-btn");
var dashAddProjectBtn = document.getElementById("dash-add-project-btn");
var pageDashboard = document.getElementById("page-dashboard");
var pageGantt = document.getElementById("page-gantt");
var timelineToggle = document.getElementById("timeline-toggle");
var timelineStream = document.getElementById("timeline-stream");
var timelineEmpty = document.getElementById("timeline-empty");
var dashTodayLabel = document.getElementById("dash-today-label");
var dashStatus = document.getElementById("dash-status");
var dashEmpty = document.getElementById("dash-empty");
var dashContent = document.getElementById("dash-content");
var ganttProjectName = document.getElementById("gantt-project-name");
var projectMenuBtn = document.getElementById("project-menu-btn");
var projectMenuPanel = document.getElementById("project-menu-panel");
var renameProjectBtn = document.getElementById("rename-project-btn");
var deleteProjectBtn = document.getElementById("delete-project-btn");
var projectModal = document.getElementById("project-modal");
var projectForm = document.getElementById("project-form");
var projectFormHeading = document.getElementById("project-form-heading");
var projectEditId = document.getElementById("project-edit-id");
var projectNameInput = document.getElementById("project-name");
var projectSaveBtn = document.getElementById("project-save-btn");
var projectCancelBtn = document.getElementById("project-cancel-btn");
var projectModalCloseBtn = document.getElementById("project-modal-close-btn");
var ganttGutter = document.getElementById("gantt-gutter");
var workspaceViewButtons = Array.prototype.slice.call(document.querySelectorAll("button[data-workspace-view]"));
var calYearEl = document.getElementById("cal-year");
var calMonthEl = document.getElementById("cal-month");
var calGrid = document.getElementById("cal-grid");
var calList = document.getElementById("cal-list");
var calOverlay = document.getElementById("cal-overlay");
var calDialogTitle = document.getElementById("cal-dialog-title");
var calDialogEvents = document.getElementById("cal-dialog-events");
var calYear = null;
var calMonth = null;
var holidays = {};
var holidaysPromise = null;
var DAYS_JA = ["日", "月", "火", "水", "木", "金", "土"];
var FALLBACK_HOLIDAYS = {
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
  "2026-11-23": "勤労感謝の日"
};
var GANTT_HEADER_HEIGHT = 85;
var GANTT_BAR_HEIGHT = 30;
var GANTT_PADDING = 18;
var GANTT_ROW_HEIGHT = GANTT_BAR_HEIGHT + GANTT_PADDING;
var DRAG_MOVE_PX = 8;
var ganttPointerDownAt = 0;
var ganttPointerX = 0;
var ganttPointerY = 0;
var ganttPointerMoved = false;
var undoTimer = null;
var undoRestore = null;
var patchTimers = {};
var pendingPatches = {};

function setDashStatus(message, kind) {
  dashStatus.textContent = message || "";
  dashStatus.classList.remove("is-busy", "is-error");
  if (kind === "busy") {
    dashStatus.classList.add("is-busy");
  } else if (kind === "error") {
    dashStatus.classList.add("is-error");
  }
}

function parseRoute() {
  var path = window.location.pathname.replace(/\/+$/, "") || "/";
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
  ganttProjectName.textContent = project ? project.name : "";
  document.title = project ? project.name + " — 日程管理" : "日程管理";
}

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

function localToday() {
  return formatDate(new Date());
}

function addDays(iso, days) {
  var parts = String(iso || "").split("-").map(Number);
  var date = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  date.setDate(date.getDate() + days);
  return formatDate(date);
}

function defaultTaskDates() {
  var reals = realTasks();
  if (reals.length) {
    var lastEnd = reals.reduce(function (latest, task) {
      return task.end > latest ? task.end : latest;
    }, reals[0].end);
    var start = addDays(lastEnd, 1);
    return { start: start, end: addDays(start, 2) };
  }
  var today = localToday();
  return { start: today, end: addDays(today, 2) };
}

function isOverdue(task) {
  if (!task || isSpacer(task) || Number(task.progress) >= 100) {
    return false;
  }
  return String(task.end) < localToday();
}

function taskStatusLabel(task) {
  var progress = Number(task && task.progress);
  if (!isFinite(progress) || progress <= 0) {
    return "未着手";
  }
  if (progress >= 100) {
    return "完了";
  }
  return "対応中";
}

function statusBadgeHtml(task) {
  var label = taskStatusLabel(task);
  return '<span class="tbl-status" data-status="' + escapeHtml(label) + '">' + escapeHtml(label) + "</span>";
}

function syncStatusPreview() {
  var preview = document.getElementById("task-status-preview");
  if (!preview) {
    return;
  }
  var label = taskStatusLabel({ progress: document.getElementById("task-progress").value });
  preview.setAttribute("data-status", label);
  preview.textContent = label;
}

function currentProject() {
  return projects.find(function (project) {
    return project.id === currentProjectId;
  }) || null;
}

function requireProject() {
  if (!currentProjectId) {
    setStatus("先にプロジェクトを追加してください。");
    return false;
  }
  return true;
}

function persistProjectId() {
  if (currentProjectId) {
    window.localStorage.setItem(PROJECT_STORAGE_KEY, currentProjectId);
  } else {
    window.localStorage.removeItem(PROJECT_STORAGE_KEY);
  }
}

function renderProjectSelect() {
  var previous = currentProjectId;
  projectSelect.innerHTML = "";
  if (!projects.length) {
    var empty = document.createElement("option");
    empty.value = "";
    empty.textContent = "プロジェクトがありません";
    projectSelect.appendChild(empty);
    projectSelect.disabled = true;
    renameProjectBtn.disabled = true;
    deleteProjectBtn.disabled = true;
    projectMenuBtn.disabled = true;
    openAddModalBtn.disabled = true;
    currentProjectId = "";
    persistProjectId();
    updateGanttHeading();
    return;
  }
  projects.forEach(function (project) {
    var option = document.createElement("option");
    option.value = project.id;
    option.textContent = project.name;
    projectSelect.appendChild(option);
  });
  if (!projects.some(function (project) { return project.id === previous; })) {
    currentProjectId = projects[0].id;
  }
  projectSelect.value = currentProjectId;
  projectSelect.disabled = false;
  renameProjectBtn.disabled = false;
  deleteProjectBtn.disabled = false;
  projectMenuBtn.disabled = false;
  openAddModalBtn.disabled = false;
  persistProjectId();
  updateGanttHeading();
}

function openProjectModal(mode, project) {
  projectForm.reset();
  if (mode === "rename" && project) {
    projectEditId.value = project.id;
    projectNameInput.value = project.name;
    projectFormHeading.textContent = "プロジェクト名を変更";
    projectSaveBtn.textContent = "更新";
  } else {
    projectEditId.value = "";
    projectNameInput.value = "";
    projectFormHeading.textContent = "プロジェクトを追加";
    projectSaveBtn.textContent = "追加";
  }
  if (!projectModal.open) {
    projectModal.showModal();
  }
  window.setTimeout(function () {
    projectNameInput.focus();
  }, 0);
}

function closeProjectModal() {
  if (projectModal.open) {
    projectModal.close();
  }
}

function resetGanttPointerState() {
  ganttPointerDownAt = 0;
  ganttPointerMoved = false;
}

function wasLongPressOrDrag() {
  return ganttPointerMoved;
}

function bindGanttPressGuard(container) {
  if (!container || container.dataset.pressGuardBound === "true") {
    return;
  }
  container.dataset.pressGuardBound = "true";
  container.addEventListener(
    "pointerdown",
    function (event) {
      ganttPointerDownAt = Date.now();
      ganttPointerX = event.clientX;
      ganttPointerY = event.clientY;
      ganttPointerMoved = false;
    },
    true
  );
  container.addEventListener(
    "pointermove",
    function (event) {
      if (!ganttPointerDownAt) {
        return;
      }
      if (
        Math.abs(event.clientX - ganttPointerX) > DRAG_MOVE_PX ||
        Math.abs(event.clientY - ganttPointerY) > DRAG_MOVE_PX
      ) {
        ganttPointerMoved = true;
      }
    },
    true
  );
  container.addEventListener("pointercancel", resetGanttPointerState, true);
}

function isSpacer(task) {
  return Boolean(task && task.row_type === "spacer");
}

function realTasks() {
  return tasks.filter(function (task) {
    return !isSpacer(task);
  });
}

function toGanttTasks() {
  return tasks.map(function (task) {
    var item = {
      id: task.id,
      name: isSpacer(task) ? " " : task.name,
      start: task.start,
      end: task.end,
      progress: isSpacer(task) ? 0 : task.progress,
      dependencies: isSpacer(task) ? "" : task.dependencies
    };
    if (isSpacer(task)) {
      item.custom_class = "is-spacer";
    } else if (isOverdue(task)) {
      item.custom_class = "is-overdue";
    } else if (taskStatusLabel(task) === "完了") {
      item.custom_class = "is-done";
    }
    return item;
  });
}

function insertRowLabel(index) {
  if (index <= 0) {
    return "上に空行を追加";
  }
  if (index >= tasks.length) {
    return "下に空行を追加";
  }
  return "この間に空行を追加";
}

function renderGutter() {
  ganttGutter.innerHTML = "";
  var height = GANTT_HEADER_HEIGHT + Math.max(tasks.length, 1) * GANTT_ROW_HEIGHT;
  if (ganttInstance && ganttInstance.$container && ganttInstance.$container.style.height) {
    height = parseInt(ganttInstance.$container.style.height, 10) || height;
  }
  ganttGutter.style.minHeight = height + "px";

  for (var index = 0; index <= tasks.length; index += 1) {
    var insertBtn = document.createElement("button");
    insertBtn.type = "button";
    insertBtn.className = "insert-row-btn";
    insertBtn.dataset.insertIndex = String(index);
    insertBtn.title = insertRowLabel(index);
    insertBtn.setAttribute("aria-label", insertRowLabel(index));
    insertBtn.textContent = "+";
    insertBtn.style.top = GANTT_HEADER_HEIGHT + index * GANTT_ROW_HEIGHT - 10 + "px";
    ganttGutter.appendChild(insertBtn);
  }

  tasks.forEach(function (task, index) {
    if (!isSpacer(task)) {
      return;
    }
    var removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "remove-spacer-btn";
    removeBtn.dataset.removeId = task.id;
    removeBtn.title = "空行を削除";
    removeBtn.setAttribute("aria-label", "空行を削除");
    removeBtn.textContent = "×";
    removeBtn.style.top = GANTT_HEADER_HEIGHT + index * GANTT_ROW_HEIGHT + GANTT_ROW_HEIGHT / 2 - 10 + "px";
    ganttGutter.appendChild(removeBtn);
  });
}

function insertSpacer(index) {
  if (!requireProject()) {
    return Promise.resolve();
  }
  var anchor = realTasks()[0] || tasks[0];
  var day = anchor ? anchor.start : formatDate(new Date());
  return api("/api/tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project_id: currentProjectId,
      row_type: "spacer",
      name: "",
      start: day,
      end: day,
      progress: 0,
      dependencies: "",
      index: index
    })
  })
    .then(function (created) {
      return loadTasks("空行を追加しました。", { focusId: created && created.id });
    })
    .catch(function (error) {
      console.error(error);
      setStatus("空行の追加に失敗しました: " + error.message, "error");
    });
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDate(value) {
  var date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  var year = date.getFullYear();
  var month = String(date.getMonth() + 1).padStart(2, "0");
  var day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function selectedDependencies() {
  return confirmedDepIds.join(",");
}

function getCheckedDepCheckboxes() {
  return Array.prototype.slice.call(cdList.querySelectorAll('input[type="checkbox"]'));
}

function getCheckedDepIds() {
  return getCheckedDepCheckboxes()
    .filter(function (checkbox) {
      return checkbox.checked;
    })
    .map(function (checkbox) {
      return checkbox.value;
    });
}

function getCheckedDepLabels() {
  return getCheckedDepCheckboxes()
    .filter(function (checkbox) {
      return checkbox.checked;
    })
    .map(function (checkbox) {
      return checkbox.parentElement.textContent.trim();
    });
}

function updateTriggerText() {
  var labels = getCheckedDepLabels();
  cdTriggerText.textContent = labels.length > 0 ? labels.join("、") : "選択してください";
}

function renderDepTags(ids) {
  if (!ids.length) {
    cdResultBody.innerHTML = '<span class="cd-empty">なし</span>';
    return;
  }
  cdResultBody.innerHTML = ids
    .map(function (id) {
      return '<span class="cd-tag">' + escapeHtml(taskNameById(id)) + "</span>";
    })
    .join("");
}

function openDepPanel() {
  cdPanel.hidden = false;
  cdTrigger.setAttribute("aria-expanded", "true");
}

function closeDepPanel() {
  if (!cdPanel.hidden) {
    confirmedDepIds = getCheckedDepIds();
    updateTriggerText();
    renderDepTags(confirmedDepIds);
  }
  cdPanel.hidden = true;
  cdTrigger.setAttribute("aria-expanded", "false");
}

function confirmDependencies() {
  confirmedDepIds = getCheckedDepIds();
  updateTriggerText();
  renderDepTags(confirmedDepIds);
  cdPanel.hidden = true;
  cdTrigger.setAttribute("aria-expanded", "false");
}

function fillDependencySelect(excludeId) {
  var previously = confirmedDepIds.slice();
  cdList.innerHTML = "";
  var options = realTasks().filter(function (task) {
    return task.id !== excludeId;
  });
  if (!options.length) {
    var emptyItem = document.createElement("li");
    emptyItem.className = "cd-empty-item";
    emptyItem.textContent = "選択できるタスクがありません";
    cdList.appendChild(emptyItem);
  } else {
    options.forEach(function (task) {
      var item = document.createElement("li");
      var label = document.createElement("label");
      label.className = "cd-item";
      var checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = task.id;
      checkbox.checked = previously.indexOf(task.id) !== -1;
      checkbox.addEventListener("change", function () {
        confirmedDepIds = getCheckedDepIds();
        updateTriggerText();
        renderDepTags(confirmedDepIds);
      });
      label.appendChild(checkbox);
      label.appendChild(document.createTextNode(" " + task.name));
      item.appendChild(label);
      cdList.appendChild(item);
    });
  }
  updateTriggerText();
}

function setDependencySelection(value) {
  confirmedDepIds = String(value || "").split(",").filter(Boolean);
  getCheckedDepCheckboxes().forEach(function (checkbox) {
    checkbox.checked = confirmedDepIds.indexOf(checkbox.value) !== -1;
  });
  updateTriggerText();
  renderDepTags(confirmedDepIds);
  closeDepPanel();
}

function openTaskModal() {
  if (!taskModal.open) {
    taskModal.showModal();
  }
  window.setTimeout(function () {
    document.getElementById("task-name").focus();
  }, 0);
}

function closeTaskModal() {
  if (taskModal.open) {
    taskModal.close();
  }
}

function resetForm() {
  selectedId = null;
  form.reset();
  document.getElementById("task-id").value = "";
  var dates = defaultTaskDates();
  document.getElementById("task-start").value = dates.start;
  document.getElementById("task-end").value = dates.end;
  document.getElementById("task-progress").value = "0";
  syncStatusPreview();
  formHeading.textContent = "タスクを追加";
  saveButton.textContent = "追加";
  confirmedDepIds = [];
  fillDependencySelect(null);
  renderDepTags([]);
  closeDepPanel();
  renderTable();
}

function startAddFromSpacer(task) {
  selectedId = task.id;
  form.reset();
  document.getElementById("task-id").value = task.id;
  document.getElementById("task-name").value = "";
  document.getElementById("task-start").value = task.start || defaultTaskDates().start;
  document.getElementById("task-end").value = task.end || defaultTaskDates().end;
  document.getElementById("task-progress").value = "0";
  syncStatusPreview();
  confirmedDepIds = [];
  fillDependencySelect(task.id);
  renderDepTags([]);
  closeDepPanel();
  formHeading.textContent = "タスクを追加";
  saveButton.textContent = "追加";
  renderTable();
  openTaskModal();
}

function spacerIndexFromPoint(container, clientY) {
  var rect = container.getBoundingClientRect();
  var y = clientY - rect.top;
  if (y < GANTT_HEADER_HEIGHT) {
    return -1;
  }
  return Math.floor((y - GANTT_HEADER_HEIGHT) / GANTT_ROW_HEIGHT);
}

function renderSpacerHits() {
  var container = ganttInstance && ganttInstance.$container;
  if (!container) {
    return;
  }
  Array.prototype.slice.call(container.querySelectorAll(".spacer-hit")).forEach(function (hit) {
    hit.remove();
  });
  tasks.forEach(function (task, index) {
    if (!isSpacer(task)) {
      return;
    }
    var hit = document.createElement("button");
    hit.type = "button";
    hit.className = "spacer-hit";
    hit.dataset.spacerId = task.id;
    hit.dataset.rowIndex = String(index);
    hit.title = "クリックしてタスクを追加";
    hit.setAttribute("aria-label", "空行にタスクを追加");
    hit.style.top = GANTT_HEADER_HEIGHT + index * GANTT_ROW_HEIGHT + "px";
    hit.style.height = GANTT_ROW_HEIGHT + "px";
    hit.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (wasLongPressOrDrag()) {
        resetGanttPointerState();
        return;
      }
      startAddFromSpacer(task);
    });
    container.appendChild(hit);
  });
  if (container.dataset.spacerClickBound === "true") {
    return;
  }
  container.dataset.spacerClickBound = "true";
  container.addEventListener("click", function (event) {
    if (event.target.closest(".spacer-hit")) {
      return;
    }
    var index = spacerIndexFromPoint(container, event.clientY);
    if (index < 0 || index >= tasks.length) {
      return;
    }
    var task = tasks[index];
    if (!isSpacer(task)) {
      return;
    }
    if (wasLongPressOrDrag()) {
      resetGanttPointerState();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    startAddFromSpacer(task);
  });
}

function startEdit(task) {
  selectedId = task.id;
  document.getElementById("task-id").value = task.id;
  document.getElementById("task-name").value = task.name;
  document.getElementById("task-start").value = task.start;
  document.getElementById("task-end").value = task.end;
  document.getElementById("task-progress").value = String(task.progress);
  syncStatusPreview();
  fillDependencySelect(task.id);
  setDependencySelection(task.dependencies);
  formHeading.textContent = "タスクを編集";
  saveButton.textContent = "更新";
  renderTable();
  openTaskModal();
}

function taskNameById(taskId) {
  var found = tasks.find(function (task) {
    return task.id === taskId;
  });
  return found ? found.name : taskId;
}

function renderTable() {
  tableBody.innerHTML = "";
  tasks.forEach(function (task, index) {
    if (isSpacer(task)) {
      return;
    }
    var row = document.createElement("tr");
    var classes = [];
    if (task.id === selectedId) {
      classes.push("is-selected");
    }
    if (isOverdue(task)) {
      classes.push("is-overdue");
    }
    row.className = classes.join(" ");
    var depLabel = String(task.dependencies || "")
      .split(",")
      .filter(Boolean)
      .map(taskNameById)
      .join("、");
    var overdueMark = isOverdue(task) ? '<span class="overdue-badge">遅延</span>' : "";
    var upDisabled = index === 0 ? " disabled" : "";
    var downDisabled = index === tasks.length - 1 ? " disabled" : "";
    row.innerHTML =
      "<td>" + escapeHtml(task.name) + overdueMark + "</td>" +
      "<td>" + escapeHtml(task.start) + "</td>" +
      "<td>" + escapeHtml(task.end) + "</td>" +
      "<td>" + statusBadgeHtml(task) + "</td>" +
      "<td>" + escapeHtml(task.progress) + "%</td>" +
      "<td>" + escapeHtml(depLabel || "なし") + "</td>" +
      '<td class="task-row-actions">' +
      '<button type="button" data-action="up" data-id="' + escapeHtml(task.id) + '"' + upDisabled + ">上へ</button>" +
      '<button type="button" data-action="down" data-id="' + escapeHtml(task.id) + '"' + downDisabled + ">下へ</button>" +
      '<button type="button" data-action="edit" data-id="' + escapeHtml(task.id) + '">編集</button>' +
      '<button type="button" data-action="delete" data-id="' + escapeHtml(task.id) + '">削除</button>' +
      "</td>";
    tableBody.appendChild(row);
  });
  var hasTasks = realTasks().length > 0;
  if (taskEmpty) {
    taskEmpty.hidden = hasTasks;
  }
  if (tableWrap) {
    tableWrap.hidden = !hasTasks;
  }
  renderTimeline();
}

function moveTask(taskId, delta) {
  var index = tasks.findIndex(function (item) {
    return item.id === taskId;
  });
  if (index < 0) {
    return;
  }
  var next = index + delta;
  if (next < 0 || next >= tasks.length) {
    return;
  }
  setStatus("保存中…", "busy");
  api("/api/tasks/" + encodeURIComponent(taskId), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ index: next })
  })
    .then(function () {
      return loadTasks("並び順を保存しました。", { focusId: taskId });
    })
    .catch(function (error) {
      console.error(error);
      setStatus("並び替えに失敗しました: " + error.message, "error");
    });
}

function ignoreVerticalWheelOnGantt(container) {
  if (!container) {
    return;
  }
  container.addEventListener(
    "wheel",
    function (event) {
      if (event.shiftKey) {
        return;
      }
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      var deltaY = event.deltaY;
      if (event.deltaMode === 1) {
        deltaY *= 16;
      } else if (event.deltaMode === 2) {
        deltaY *= window.innerHeight;
      }
      window.scrollBy(0, deltaY);
    },
    { passive: false }
  );
}

function applyMonthDisplayRange(gantt) {
  if (!gantt || !gantt.options || !Array.isArray(gantt.options.view_modes)) {
    return;
  }
  gantt.options.infinite_padding = false;
  gantt.options.view_modes.forEach(function (mode) {
    if (mode.name === "Month") {
      mode.padding = ["2y", "2y"];
      mode.column_width = 140;
    }
  });
}

function renderEmptyGantt(message) {
  ganttInstance = null;
  chartElement.innerHTML = '<p class="gantt-empty">' + escapeHtml(message) + "</p>";
  renderGutter();
  scrollTodayBtn.disabled = true;
}

function getGanttScrollEl() {
  var container = (ganttInstance && ganttInstance.$container) || chartElement.querySelector(".gantt-container");
  var board = document.querySelector(".gantt-scroll");
  var candidates = [container, board];
  var index;
  for (index = 0; index < candidates.length; index += 1) {
    var el = candidates[index];
    if (el && el.scrollWidth > el.clientWidth + 2) {
      return el;
    }
  }
  return container || board;
}

function captureScrollLeft() {
  var el = getGanttScrollEl();
  if (!el) {
    return null;
  }
  var max = Math.max(el.scrollWidth - el.clientWidth, 1);
  return {
    left: el.scrollLeft,
    ratio: el.scrollLeft / max
  };
}

function scrollRowIntoView(taskId) {
  var hit = chartElement.querySelector('[data-spacer-id="' + taskId + '"]');
  var bar = chartElement.querySelector('.bar-wrapper[data-id="' + taskId + '"]');
  var el = hit || bar;
  if (el) {
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

function applyScrollLeft(saved, focusId) {
  window.requestAnimationFrame(function () {
    window.requestAnimationFrame(function () {
      if (focusId) {
        scrollRowIntoView(focusId);
        return;
      }
      var el = getGanttScrollEl();
      if (!el || !saved) {
        return;
      }
      var max = Math.max(el.scrollWidth - el.clientWidth, 0);
      if (saved.ratio != null && max > 0) {
        el.scrollLeft = saved.ratio * max;
      } else {
        el.scrollLeft = saved.left || 0;
      }
    });
  });
}

function scrollGanttToToday() {
  var container = getGanttScrollEl();
  var highlight = chartElement.querySelector(".current-highlight");
  if (!container || !highlight) {
    setStatus("今日の列が見つかりません。", "error");
    return;
  }
  var containerRect = container.getBoundingClientRect();
  var highlightRect = highlight.getBoundingClientRect();
  container.scrollLeft += highlightRect.left - containerRect.left - container.clientWidth / 2 + highlightRect.width / 2;
  setStatus("今日の位置を表示しています。");
}

function decorateBars() {
  Array.prototype.slice.call(chartElement.querySelectorAll(".bar-wrapper:not(.is-spacer)")).forEach(function (el) {
    el.setAttribute("title", "ドラッグで日程、クリックで編集");
  });
}

function freezeGanttAnimations() {
  Array.prototype.slice.call(chartElement.querySelectorAll("animate")).forEach(function (el) {
    var target = el.parentNode;
    var name = el.getAttribute("attributeName");
    var to = el.getAttribute("to");
    if (target && name && to != null) {
      target.setAttribute(name, to);
    }
    el.remove();
  });
}

function renderGantt(options) {
  options = options || {};
  var savedScroll = captureScrollLeft();
  chartElement.innerHTML = "";
  if (!currentProjectId) {
    renderEmptyGantt("プロジェクトを追加すると、タスクを登録できます。");
    return;
  }
  if (!tasks.length) {
    renderEmptyGantt("このプロジェクトにはまだタスクがありません。「タスクを追加」か、左の + で空行を追加してください。");
    return;
  }
  var mount = document.createElement("div");
  mount.id = "gantt-chart-mount";
  chartElement.appendChild(mount);

  ganttInstance = new Gantt(mount, toGanttTasks(), {
    view_mode: currentViewMode,
    scroll_to: "start",
    language: "ja",
    bar_height: GANTT_BAR_HEIGHT,
    padding: GANTT_PADDING,
    upper_header_height: 45,
    lower_header_height: 30,
    container_height: "auto",
    infinite_padding: false,
    readonly_dates: false,
    readonly_progress: false,
    on_date_change: function (task, start, end) {
      ganttPointerMoved = true;
      var current = tasks.find(function (item) {
        return item.id === task.id;
      });
      if (!current || isSpacer(current)) {
        return;
      }
      patchTask(task.id, {
        start: formatDate(start),
        end: formatDate(end)
      }, "日程を保存しました。");
    },
    on_progress_change: function (task, progress) {
      ganttPointerMoved = true;
      var current = tasks.find(function (item) {
        return item.id === task.id;
      });
      if (!current || isSpacer(current)) {
        return;
      }
      patchTask(task.id, {
        progress: Math.round(progress)
      }, "進捗を保存しました。");
    },
    on_click: function (task) {
      if (wasLongPressOrDrag()) {
        resetGanttPointerState();
        return;
      }
      resetGanttPointerState();
      var found = tasks.find(function (item) {
        return item.id === task.id;
      });
      if (!found) {
        return;
      }
      if (isSpacer(found)) {
        startAddFromSpacer(found);
        return;
      }
      startEdit(found);
    }
  });

  applyMonthDisplayRange(ganttInstance);
  var container = ganttInstance.$container || chartElement.querySelector(".gantt-container");
  ignoreVerticalWheelOnGantt(container);
  bindGanttPressGuard(container);
  renderGutter();
  renderSpacerHits();
  decorateBars();
  freezeGanttAnimations();
  scrollTodayBtn.disabled = false;
  applyScrollLeft(savedScroll, options.focusId);
}

function toDateStr(year, month, day) {
  return year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

function getDaysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function isCalendarToday(year, month, day) {
  var today = new Date();
  return today.getFullYear() === year && today.getMonth() + 1 === month && today.getDate() === day;
}

function getEventsForDate(dateStr) {
  return realTasks().filter(function (task) {
    return String(task.start) <= dateStr && dateStr <= String(task.end);
  }).map(function (task) {
    return {
      id: task.id,
      title: task.name,
      start: task.start,
      end: task.end,
      progress: task.progress,
      status: taskStatusLabel(task),
      overdue: isOverdue(task)
    };
  });
}

function loadHolidays() {
  if (holidaysPromise) {
    return holidaysPromise;
  }
  holidays = FALLBACK_HOLIDAYS;
  holidaysPromise = fetch("https://holidays-jp.github.io/api/v1/date.json")
    .then(function (response) {
      return response.ok ? response.json() : null;
    })
    .catch(function () {
      return null;
    })
    .then(function (data) {
      if (data) {
        holidays = data;
      }
      if (currentWorkspaceView() === "calendar") {
        renderCalendar(calYear, calMonth);
      }
      return holidays;
    });
  return holidaysPromise;
}

function ensureCalendarMonth() {
  if (calYear !== null && calMonth !== null) {
    return;
  }
  var today = new Date();
  calYear = today.getFullYear();
  calMonth = today.getMonth() + 1;
}

function applyWorkspaceView() {
  var view = currentWorkspaceView();
  if (view !== "calendar" && view !== "tasks") {
    view = "gantt";
  }
  pageGantt.setAttribute("data-workspace-view", view);
  workspaceViewButtons.forEach(function (button) {
    button.setAttribute("aria-pressed", String(button.dataset.workspaceView === view));
  });
}

function renderWorkspace(options) {
  applyWorkspaceView();
  var view = currentWorkspaceView();
  if (view === "calendar") {
    renderCalendarView();
    return;
  }
  if (view === "tasks") {
    renderTable();
    return;
  }
  renderGantt(options);
}

function renderCalendarView() {
  ensureCalendarMonth();
  renderCalendar(calYear, calMonth);
  loadHolidays();
  window.setTimeout(function () {
    scrollCalendarToToday();
  }, 100);
}

function renderCalendar(year, month) {
  if (!year || !month) {
    return;
  }
  calYearEl.textContent = year;
  calMonthEl.textContent = month;
  renderCalendarGrid(year, month);
  renderCalendarList(year, month);
}

function appendCalendarEvents(parent, dayEvents, className, moreClassName) {
  var shown = Math.min(dayEvents.length, 2);
  for (var i = 0; i < shown; i += 1) {
    var eventEl = document.createElement("div");
    eventEl.className = className;
    eventEl.setAttribute("data-status", dayEvents[i].status);
    if (dayEvents[i].overdue) {
      eventEl.classList.add("is-overdue");
    }
    eventEl.textContent = dayEvents[i].title;
    parent.appendChild(eventEl);
  }
  if (dayEvents.length > 2) {
    var moreEl = document.createElement("div");
    moreEl.className = moreClassName;
    moreEl.textContent = "… 他" + (dayEvents.length - 2) + "件";
    parent.appendChild(moreEl);
  }
}

function renderCalendarGrid(year, month) {
  calGrid.innerHTML = "";
  var firstDow = new Date(year, month - 1, 1).getDay();
  var daysIn = getDaysInMonth(year, month);
  var prevMonth = month === 1 ? 12 : month - 1;
  var prevYear = month === 1 ? year - 1 : year;
  var prevDays = getDaysInMonth(prevYear, prevMonth);
  var total = Math.ceil((firstDow + daysIn) / 7) * 7;

  for (var i = 0; i < total; i += 1) {
    var cell = document.createElement("div");
    cell.className = "cal-cell";
    var day;
    var cellYear = year;
    var cellMonth = month;
    var isOther = false;

    if (i < firstDow) {
      day = prevDays - firstDow + i + 1;
      cellMonth = prevMonth;
      cellYear = prevYear;
      isOther = true;
    } else if (i >= firstDow + daysIn) {
      day = i - firstDow - daysIn + 1;
      cellMonth = month === 12 ? 1 : month + 1;
      cellYear = month === 12 ? year + 1 : year;
      isOther = true;
    } else {
      day = i - firstDow + 1;
    }

    var dow = i % 7;
    var dateStr = toDateStr(cellYear, cellMonth, day);
    var isHoliday = !isOther && Boolean(holidays[dateStr]);

    if (isOther) {
      cell.classList.add("cal-cell--other-month");
    }
    if (isHoliday) {
      cell.classList.add("cal-cell--holiday");
    }
    if (dow === 0 || isHoliday) {
      cell.classList.add("cal-cell--sun");
    } else if (dow === 6) {
      cell.classList.add("cal-cell--sat");
    }
    if (!isOther && isCalendarToday(year, month, day)) {
      cell.classList.add("cal-cell--today");
    }

    var numEl = document.createElement("span");
    numEl.className = "cal-date-num";
    numEl.textContent = day;
    cell.appendChild(numEl);

    if (isHoliday) {
      var holidayEl = document.createElement("span");
      holidayEl.className = "cal-holiday-name";
      holidayEl.textContent = holidays[dateStr];
      cell.appendChild(holidayEl);
    }

    if (!isOther) {
      var dayEvents = getEventsForDate(dateStr);
      if (dayEvents.length) {
        cell.classList.add("cal-cell--has-events");
        appendCalendarEvents(cell, dayEvents, "cal-event", "cal-event-more");
        (function (boundDate, boundEvents) {
          cell.addEventListener("click", function () {
            showCalendarDialog(boundDate, boundEvents);
          });
        })(dateStr, dayEvents);
      }
    }
    calGrid.appendChild(cell);
  }
}

function renderCalendarList(year, month) {
  calList.innerHTML = "";
  var daysIn = getDaysInMonth(year, month);

  for (var day = 1; day <= daysIn; day += 1) {
    var dateStr = toDateStr(year, month, day);
    var dow = new Date(year, month - 1, day).getDay();
    var isHoliday = Boolean(holidays[dateStr]);
    var dayEvents = getEventsForDate(dateStr);
    var row = document.createElement("div");
    row.className = "cal-list-row";
    row.id = "cal-row-" + dateStr;

    if (isCalendarToday(year, month, day)) {
      row.classList.add("cal-list-row--today");
    }
    if (isHoliday) {
      row.classList.add("cal-list-row--holiday");
    } else if (dow === 0) {
      row.classList.add("cal-list-row--sun");
    } else if (dow === 6) {
      row.classList.add("cal-list-row--sat");
    }
    if (dayEvents.length) {
      row.classList.add("cal-list-row--has-events");
    }

    var datePart = document.createElement("div");
    datePart.className = "cal-list-date";
    var dateNum = document.createElement("div");
    dateNum.className = "cal-list-date-num";
    dateNum.textContent = day;
    var dateDay = document.createElement("div");
    dateDay.className = "cal-list-date-day";
    dateDay.textContent = isHoliday ? "祝" : DAYS_JA[dow];
    datePart.appendChild(dateNum);
    datePart.appendChild(dateDay);
    row.appendChild(datePart);

    var eventsPart = document.createElement("div");
    eventsPart.className = "cal-list-events";
    if (!dayEvents.length) {
      var empty = document.createElement("p");
      empty.className = "cal-list-no-events";
      empty.textContent = "予定なし";
      eventsPart.appendChild(empty);
    } else {
      appendCalendarEvents(eventsPart, dayEvents, "cal-list-event", "cal-list-event-more");
      (function (boundDate, boundEvents) {
        row.addEventListener("click", function () {
          showCalendarDialog(boundDate, boundEvents);
        });
      })(dateStr, dayEvents);
    }
    row.appendChild(eventsPart);
    calList.appendChild(row);
  }
}

function showCalendarDialog(dateStr, dayEvents) {
  var parts = dateStr.split("-");
  var month = parseInt(parts[1], 10);
  var day = parseInt(parts[2], 10);
  var dow = new Date(parseInt(parts[0], 10), month - 1, day).getDay();
  calDialogTitle.textContent = month + "月" + day + "日（" + DAYS_JA[dow] + "）";
  calDialogEvents.innerHTML = "";
  dayEvents.forEach(function (eventItem) {
    var item = document.createElement("li");
    item.className = "cal-dialog-event";
    var title = document.createElement("div");
    title.className = "cal-dialog-event-title";
    title.textContent = eventItem.title;
    var statusBadge = document.createElement("span");
    statusBadge.className = "tbl-status";
    statusBadge.setAttribute("data-status", eventItem.status);
    statusBadge.textContent = eventItem.status;
    title.appendChild(statusBadge);
    if (eventItem.overdue) {
      var badge = document.createElement("span");
      badge.className = "overdue-badge";
      badge.textContent = "遅延";
      title.appendChild(badge);
    }
    var meta = document.createElement("div");
    meta.className = "cal-dialog-event-meta";
    meta.textContent = eventItem.start + " 〜 " + eventItem.end + "　進捗 " + eventItem.progress + "%";
    var hint = document.createElement("div");
    hint.className = "cal-dialog-event-hint";
    hint.textContent = "クリックして編集";
    item.appendChild(title);
    item.appendChild(meta);
    item.appendChild(hint);
    item.addEventListener("click", function () {
      var task = tasks.find(function (current) {
        return current.id === eventItem.id;
      });
      closeCalendarDialog();
      if (task) {
        startEdit(task);
      }
    });
    calDialogEvents.appendChild(item);
  });
  calOverlay.classList.add("is-open");
  calOverlay.setAttribute("aria-hidden", "false");
}

function closeCalendarDialog() {
  calOverlay.classList.remove("is-open");
  calOverlay.setAttribute("aria-hidden", "true");
}

function scrollCalendarToToday() {
  if (window.matchMedia("(min-width: 768px)").matches) {
    return;
  }
  var today = localToday();
  var target = document.getElementById("cal-row-" + today);
  if (target) {
    target.scrollIntoView({ block: "start" });
  }
}

function goCalendarToday() {
  var today = new Date();
  calYear = today.getFullYear();
  calMonth = today.getMonth() + 1;
  renderCalendar(calYear, calMonth);
  window.setTimeout(function () {
    scrollCalendarToToday();
  }, 100);
  setStatus("今月を表示しています。");
}

function api(path, options) {
  return fetch(path, options).then(function (response) {
    if (response.status === 204) {
      return null;
    }
    return response.json().then(function (body) {
      if (!response.ok) {
        throw new Error(body.error || "HTTP " + response.status);
      }
      return body;
    });
  });
}

function loadTasks(message, options) {
  options = options || {};
  if (!currentProjectId) {
    tasks = [];
    renderTable();
    renderWorkspace(options);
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
    tasks = data.tasks;
    fillDependencySelect(selectedId);
    if (selectedId) {
      var editing = tasks.find(function (task) {
        return task.id === selectedId;
      });
      if (editing) {
        setDependencySelection(editing.dependencies);
      } else {
        closeTaskModal();
      }
    }
    renderTable();
    renderWorkspace(options);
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

function taskDurationDays(task) {
  var startParts = String(task.start).split("-").map(Number);
  var endParts = String(task.end).split("-").map(Number);
  var start = new Date(startParts[0], (startParts[1] || 1) - 1, startParts[2] || 1);
  var end = new Date(endParts[0], (endParts[1] || 1) - 1, endParts[2] || 1);
  var days = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
  return Math.max(days, 1);
}

function summarizeProject(project) {
  var reals = (project.tasks || []).filter(function (task) {
    return !isSpacer(task);
  });
  var today = localToday();
  var overdue = 0;
  var remaining = 0;
  var todayActive = 0;
  var weight = 0;
  var weighted = 0;
  var minStart = null;
  var maxEnd = null;
  reals.forEach(function (task) {
    var duration = taskDurationDays(task);
    var progress = Number(task.progress) || 0;
    weight += duration;
    weighted += duration * progress;
    if (!minStart || task.start < minStart) {
      minStart = task.start;
    }
    if (!maxEnd || task.end > maxEnd) {
      maxEnd = task.end;
    }
    if (progress < 100) {
      remaining += 1;
    }
    if (isOverdue(task)) {
      overdue += 1;
    }
    if (task.start <= today && today <= task.end && progress < 100) {
      todayActive += 1;
    }
  });
  return {
    id: project.id,
    name: project.name,
    progress: weight ? Math.round(weighted / weight) : null,
    start: minStart,
    end: maxEnd,
    overdue: overdue,
    remaining: remaining,
    todayActive: todayActive,
    taskCount: reals.length,
    tasks: reals
  };
}

function collectTodayItems(summaries) {
  var today = localToday();
  var items = [];
  summaries.forEach(function (summary) {
    summary.tasks.forEach(function (task) {
      var overdue = isOverdue(task);
      var active = task.start <= today && today <= task.end && Number(task.progress) < 100;
      if (!overdue && !active) {
        return;
      }
      items.push({
        projectId: summary.id,
        projectName: summary.name,
        name: task.name,
        end: task.end,
        kind: overdue ? "overdue" : "today"
      });
    });
  });
  items.sort(function (a, b) {
    if (a.kind !== b.kind) {
      return a.kind === "overdue" ? -1 : 1;
    }
    if (a.end === b.end) {
      return 0;
    }
    return a.end < b.end ? -1 : 1;
  });
  return items.slice(0, 7);
}

function sortSummaries(summaries) {
  return summaries.slice().sort(function (a, b) {
    if (Boolean(a.overdue) !== Boolean(b.overdue)) {
      return a.overdue ? -1 : 1;
    }
    if (!a.end && !b.end) {
      return 0;
    }
    if (!a.end) {
      return 1;
    }
    if (!b.end) {
      return -1;
    }
    if (a.end === b.end) {
      return 0;
    }
    return a.end < b.end ? -1 : 1;
  });
}

function formatTimelineDate(iso) {
  var parts = String(iso).split("-").map(Number);
  if (!parts[0]) {
    return String(iso);
  }
  return parts[0] + "年" + parts[1] + "月" + parts[2] + "日";
}

function formatTimelineShortDate(iso) {
  var parts = String(iso).split("-");
  if (parts.length !== 3) {
    return String(iso);
  }
  return parts[0] + "/" + parts[1] + "/" + parts[2];
}

function sortedTimelineTasks() {
  var order = {};
  tasks.forEach(function (task, index) {
    order[task.id] = index;
  });
  return realTasks().slice().sort(function (a, b) {
    if (a.start !== b.start) {
      return a.start < b.start ? -1 : 1;
    }
    if (a.end !== b.end) {
      return a.end < b.end ? -1 : 1;
    }
    return (order[a.id] || 0) - (order[b.id] || 0);
  });
}

function appendTimelineTodayMarker(parent) {
  var marker = document.createElement("div");
  marker.className = "tl-today";
  marker.textContent = "今日 " + formatTimelineDate(localToday());
  parent.appendChild(marker);
}

function renderTimeline() {
  if (!timelineStream || !timelineEmpty) {
    return;
  }
  var items = sortedTimelineTasks();
  timelineEmpty.hidden = items.length > 0;
  timelineStream.hidden = items.length === 0;
  timelineStream.innerHTML = "";
  if (!items.length) {
    return;
  }
  var today = localToday();
  var todayInserted = false;
  var lastStart = "";
  items.forEach(function (task) {
    var start = String(task.start);
    if (!todayInserted && start > today) {
      appendTimelineTodayMarker(timelineStream);
      todayInserted = true;
    }
    if (start !== lastStart) {
      var heading = document.createElement("div");
      heading.className = "tl-date";
      if (start === today) {
        heading.classList.add("is-today");
        heading.textContent = "今日 " + formatTimelineDate(start);
        todayInserted = true;
      } else {
        heading.textContent = formatTimelineDate(start);
      }
      timelineStream.appendChild(heading);
      lastStart = start;
    }
    var overdueHtml = isOverdue(task) ? '<span class="overdue-badge">遅延</span>' : "";
    var button = document.createElement("button");
    button.type = "button";
    button.className = "tl-item";
    button.dataset.id = task.id;
    button.dataset.status = taskStatusLabel(task);
    button.title = task.name;
    button.innerHTML =
      '<div class="tl-item-head">' +
        '<span class="tl-item-name">' + escapeHtml(task.name) + "</span>" +
        statusBadgeHtml(task) + overdueHtml +
      "</div>" +
      '<p class="tl-item-meta">' +
        escapeHtml(formatTimelineShortDate(task.start)) +
        " 〜 " +
        escapeHtml(formatTimelineShortDate(task.end)) +
      "</p>";
    timelineStream.appendChild(button);
  });
  if (!todayInserted) {
    appendTimelineTodayMarker(timelineStream);
  }
}

function isTimelineOpen() {
  return pageGantt.getAttribute("data-timeline") === "open";
}

function applyTimelinePane(open) {
  pageGantt.setAttribute("data-timeline", open ? "open" : "closed");
  if (timelineToggle) {
    timelineToggle.setAttribute("aria-pressed", open ? "true" : "false");
    timelineToggle.setAttribute("aria-expanded", open ? "true" : "false");
  }
}

function readTimelineOpen() {
  var saved = window.localStorage.getItem(TIMELINE_STORAGE_KEY);
  return saved === "1";
}

function persistTimelineOpen(open) {
  window.localStorage.setItem(TIMELINE_STORAGE_KEY, open ? "1" : "0");
}

function formatTodayLabel(iso) {
  var parts = String(iso).split("-").map(Number);
  var date = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  var week = ["日", "月", "火", "水", "木", "金", "土"];
  return parts[0] + "年" + parts[1] + "月" + parts[2] + "日（" + week[date.getDay()] + "）";
}

function renderDashboard(payload) {
  var summaries = (payload.projects || []).map(summarizeProject);
  dashTodayLabel.textContent = formatTodayLabel(localToday());
  if (!summaries.length) {
    dashEmpty.hidden = false;
    dashContent.hidden = true;
    return;
  }
  dashEmpty.hidden = true;
  dashContent.hidden = false;
  var overdueTotal = 0;
  var todayTotal = 0;
  summaries.forEach(function (summary) {
    overdueTotal += summary.overdue;
    todayTotal += summary.todayActive;
  });
  document.getElementById("dash-count-projects").textContent = String(summaries.length);
  document.getElementById("dash-count-overdue").textContent = String(overdueTotal);
  document.getElementById("dash-count-today").textContent = String(todayTotal);

  var todayItems = collectTodayItems(summaries);
  var todayList = document.getElementById("dash-today-list");
  var todayEmpty = document.getElementById("dash-today-empty");
  todayList.innerHTML = "";
  if (!todayItems.length) {
    todayEmpty.hidden = false;
    todayList.hidden = true;
  } else {
    todayEmpty.hidden = true;
    todayList.hidden = false;
    todayItems.forEach(function (item) {
      var li = document.createElement("li");
      var kindLabel = item.kind === "overdue" ? "遅延" : "今日";
      var kindClass = item.kind === "overdue" ? "badge-overdue" : "badge-today";
      li.innerHTML =
        '<a href="' + projectPath(item.projectId) + '" data-nav>' +
        '<div class="today-row">' +
        '<span class="badge ' + kindClass + '">' + kindLabel + "</span>" +
        '<span class="name">' + escapeHtml(item.name) + "</span>" +
        '<span class="project">' + escapeHtml(item.projectName) + "</span>" +
        "</div></a>";
      todayList.appendChild(li);
    });
  }

  var projectList = document.getElementById("dash-project-list");
  projectList.innerHTML = "";
  sortSummaries(summaries).forEach(function (summary) {
    var li = document.createElement("li");
    var body;
    if (!summary.taskCount) {
      body = '<p class="project-meta">タスクがまだありません</p>';
    } else {
      var overdueBadge = summary.overdue
        ? ' <span class="badge badge-overdue">遅延 ' + summary.overdue + "</span>"
        : "";
      body =
        '<div class="progress">' +
        '<div class="progress-track" aria-hidden="true"><div class="progress-fill" style="width: ' +
        summary.progress +
        '%"></div></div>' +
        '<span class="progress-value">' + summary.progress + "%</span></div>" +
        '<p class="project-meta">' +
        escapeHtml(summary.start) + " 〜 " + escapeHtml(summary.end) +
        overdueBadge + "　残り " + summary.remaining + "</p>";
    }
    li.innerHTML =
      '<a class="project-card" href="' + projectPath(summary.id) + '" data-nav>' +
      '<div class="project-head"><h3>' + escapeHtml(summary.name) +
      '</h3><span class="open-label">開く</span></div>' + body + "</a>";
    projectList.appendChild(li);
  });
}

function loadDashboard(message) {
  if (message) {
    setDashStatus(message);
  } else {
    setDashStatus("読み込んでいます…", "busy");
  }
  return api("/api/dashboard")
    .then(function (data) {
      renderDashboard(data);
      setDashStatus(message || "");
    })
    .catch(function (error) {
      console.error(error);
      setDashStatus("読み込めませんでした。サーバーが起動しているか確認してください。", "error");
    });
}

function boot() {
  var route = parseRoute();
  pageDashboard.hidden = route.page !== "dashboard";
  pageGantt.hidden = route.page !== "gantt";
  closeProjectMenu();
  closeCalendarDialog();
  if (route.page === "dashboard") {
    document.title = "日程管理";
    closeTaskModal();
    return loadDashboard();
  }
  applyWorkspaceView();
  applyTimelinePane(readTimelineOpen());
  loadingElement.hidden = false;
  chartElement.setAttribute("aria-busy", "true");
  var hints = {
    calendar: "日付を押すとその日のタスクを確認できます。タスクを押すと編集できます。",
    tasks: "一覧から編集・並び替え・削除ができます。",
    gantt: "タスクバーをドラッグして日程を、ハンドルで進捗を変えられます。変更は保存されます。"
  };
  return loadApp(hints[currentWorkspaceView()] || hints.gantt).catch(function (error) {
    console.error(error);
    loadingElement.hidden = true;
    setStatus("タスクを読み込めませんでした。サーバーが起動しているか確認してください。", "error");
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

function restoreDeletedProject(id, name, snapshotTasks) {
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

function closeProjectMenu() {
  projectMenuPanel.hidden = true;
  projectMenuBtn.setAttribute("aria-expanded", "false");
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
    startEdit(task);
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

calOverlay.addEventListener("click", function (event) {
  if (event.target === calOverlay) {
    closeCalendarDialog();
  }
});

document.addEventListener("keydown", function (event) {
  if (event.key === "Escape" && calOverlay.classList.contains("is-open")) {
    closeCalendarDialog();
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
  var payload = {
    name: document.getElementById("task-name").value.trim(),
    start: document.getElementById("task-start").value,
    end: document.getElementById("task-end").value,
    progress: Number(document.getElementById("task-progress").value),
    dependencies: selectedDependencies()
  };
  var editingId = document.getElementById("task-id").value;
  var existing = tasks.find(function (item) {
    return item.id === editingId;
  });
  var convertingSpacer = Boolean(existing && isSpacer(existing));
  if (convertingSpacer) {
    payload.row_type = "task";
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
        body: JSON.stringify(Object.assign({ project_id: currentProjectId }, payload))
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
  resetForm();
  openTaskModal();
});

projectSelect.addEventListener("change", function () {
  closeTaskModal();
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

dashAddProjectBtn.addEventListener("click", function () {
  openProjectModal("add");
});

projectMenuBtn.addEventListener("click", function (event) {
  event.stopPropagation();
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
      var snapshotTasks = (data && data.tasks) || [];
      return api("/api/projects/" + encodeURIComponent(snapshotId), { method: "DELETE" }).then(function () {
        return snapshotTasks;
      });
    })
    .then(function (snapshotTasks) {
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
            return restoreDeletedProject(snapshotId, snapshotName, snapshotTasks);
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
        navigate(projectPath(project.id));
        return;
      }
      if (isDashboard()) {
        return loadDashboard("プロジェクト名を変更しました。");
      }
      return loadApp("プロジェクト名を変更しました。");
    })
    .catch(function (error) {
      console.error(error);
      var text = "保存に失敗しました: " + error.message;
      if (isDashboard()) {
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
  if (event.target === taskModal) {
    closeTaskModal();
  }
});

taskModal.addEventListener("close", function () {
  resetForm();
});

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
    navigate(nav.getAttribute("href"));
  }
  if (cdDropdown && !cdDropdown.contains(event.target)) {
    closeDepPanel();
  }
  if (!event.target.closest(".project-menu")) {
    closeProjectMenu();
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
    insertSpacer(Number(insertBtn.dataset.insertIndex));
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

