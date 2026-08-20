var ganttInstance = null;
var tasks = [];
var selectedId = null;
var chartElement = document.getElementById("gantt-chart");
var loadingElement = document.getElementById("loading");
var statusElement = document.getElementById("status");
var viewButtons = Array.prototype.slice.call(document.querySelectorAll("[data-view-mode]"));
var form = document.getElementById("task-form");
var formHeading = document.getElementById("form-heading");
var saveButton = document.getElementById("save-button");
var cancelButton = document.getElementById("cancel-button");
var tableBody = document.getElementById("task-table-body");
var currentViewMode = "Week";
var confirmedDepIds = [];
var cdDropdown = document.getElementById("cd-dropdown");
var cdTrigger = document.getElementById("cd-trigger");
var cdTriggerText = document.getElementById("cd-trigger-text");
var cdPanel = document.getElementById("cd-panel");
var cdList = document.getElementById("cd-list");
var cdConfirmBtn = document.getElementById("cd-confirm-btn");
var cdResultBody = document.getElementById("cd-result-body");
var taskModal = document.getElementById("task-modal");
var openAddModalBtn = document.getElementById("open-add-modal");
var modalCloseBtn = document.getElementById("modal-close-btn");
var ganttGutter = document.getElementById("gantt-gutter");
var GANTT_HEADER_HEIGHT = 85;
var GANTT_BAR_HEIGHT = 30;
var GANTT_PADDING = 18;
var GANTT_ROW_HEIGHT = GANTT_BAR_HEIGHT + GANTT_PADDING;
var LONG_PRESS_MS = 400;
var DRAG_MOVE_PX = 8;
var ganttPointerDownAt = 0;
var ganttPointerX = 0;
var ganttPointerY = 0;
var ganttPointerMoved = false;

function resetGanttPointerState() {
  ganttPointerDownAt = 0;
  ganttPointerMoved = false;
}

function wasLongPressOrDrag() {
  if (ganttPointerMoved) {
    return true;
  }
  if (!ganttPointerDownAt) {
    return false;
  }
  return Date.now() - ganttPointerDownAt >= LONG_PRESS_MS;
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
  container.addEventListener(
    "pointerup",
    function () {
      if (ganttPointerDownAt && Date.now() - ganttPointerDownAt >= LONG_PRESS_MS) {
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
  var anchor = realTasks()[0] || tasks[0];
  var day = anchor ? anchor.start : formatDate(new Date());
  return api("/api/tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      row_type: "spacer",
      name: "",
      start: day,
      end: day,
      progress: 0,
      dependencies: "",
      index: index
    })
  })
    .then(function () {
      return loadTasks("空行を追加しました。");
    })
    .catch(function (error) {
      console.error(error);
      setStatus("空行の追加に失敗しました: " + error.message);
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
  cdPanel.hidden = true;
  cdTrigger.setAttribute("aria-expanded", "false");
}

function confirmDependencies() {
  confirmedDepIds = getCheckedDepIds();
  updateTriggerText();
  renderDepTags(confirmedDepIds);
  closeDepPanel();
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
      checkbox.addEventListener("change", updateTriggerText);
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
  document.getElementById("task-progress").value = "0";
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
  document.getElementById("task-start").value = "";
  document.getElementById("task-end").value = "";
  document.getElementById("task-progress").value = "0";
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
  tasks.forEach(function (task) {
    var row = document.createElement("tr");
    var classes = [];
    if (task.id === selectedId) {
      classes.push("is-selected");
    }
    if (isSpacer(task)) {
      classes.push("is-spacer");
    }
    row.className = classes.join(" ");
    if (isSpacer(task)) {
      row.dataset.id = task.id;
      row.innerHTML =
        '<td colspan="5">（空行）</td>' +
        '<td class="task-row-actions">' +
        '<button type="button" data-action="delete" data-id="' + escapeHtml(task.id) + '">削除</button>' +
        "</td>";
      tableBody.appendChild(row);
      return;
    }
    var depLabel = String(task.dependencies || "")
      .split(",")
      .filter(Boolean)
      .map(taskNameById)
      .join("、");
    row.innerHTML =
      "<td>" + escapeHtml(task.name) + "</td>" +
      "<td>" + escapeHtml(task.start) + "</td>" +
      "<td>" + escapeHtml(task.end) + "</td>" +
      "<td>" + escapeHtml(task.progress) + "%</td>" +
      "<td>" + escapeHtml(depLabel || "なし") + "</td>" +
      '<td class="task-row-actions">' +
      '<button type="button" data-action="edit" data-id="' + escapeHtml(task.id) + '">編集</button>' +
      '<button type="button" data-action="delete" data-id="' + escapeHtml(task.id) + '">削除</button>' +
      "</td>";
    tableBody.appendChild(row);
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

function renderGantt() {
  chartElement.innerHTML = "";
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

  var container = ganttInstance.$container || chartElement.querySelector(".gantt-container");
  ignoreVerticalWheelOnGantt(container);
  bindGanttPressGuard(container);
  renderGutter();
  renderSpacerHits();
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

function loadTasks(message) {
  return api("/api/tasks").then(function (data) {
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
    renderGantt();
    chartElement.setAttribute("aria-busy", "false");
    loadingElement.hidden = true;
    if (message) {
      setStatus(message);
    }
  });
}

function patchTask(taskId, body, successMessage) {
  return api("/api/tasks/" + encodeURIComponent(taskId), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  })
    .then(function (updated) {
      tasks = tasks.map(function (task) {
        return task.id === updated.id ? updated : task;
      });
      renderTable();
      setStatus(successMessage);
    })
    .catch(function (error) {
      console.error(error);
      setStatus("保存に失敗しました: " + error.message);
      return loadTasks();
    });
}

viewButtons.forEach(function (button) {
  button.addEventListener("click", function () {
    if (!ganttInstance) {
      return;
    }
    currentViewMode = button.dataset.viewMode;
    ganttInstance.change_view_mode(currentViewMode, true);
    viewButtons.forEach(function (item) {
      item.setAttribute("aria-pressed", String(item === button));
    });
    setStatus(currentViewMode + "表示に切り替えました。");
  });
});

form.addEventListener("submit", function (event) {
  event.preventDefault();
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
        body: JSON.stringify(payload)
      });

  request
    .then(function () {
      closeTaskModal();
      return loadTasks(editingId && !convertingSpacer ? "タスクを更新しました。" : "タスクを追加しました。");
    })
    .catch(function (error) {
      console.error(error);
      setStatus("保存に失敗しました: " + error.message);
    });
});

openAddModalBtn.addEventListener("click", function () {
  resetForm();
  openTaskModal();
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
  if (!cdDropdown.contains(event.target)) {
    closeDepPanel();
  }
});

cdConfirmBtn.addEventListener("click", function () {
  confirmDependencies();
});

tableBody.addEventListener("click", function (event) {
  var button = event.target.closest("button[data-action]");
  if (!button) {
    var spacerRow = event.target.closest("tr.is-spacer");
    if (!spacerRow) {
      return;
    }
    var spacer = tasks.find(function (item) {
      return item.id === spacerRow.dataset.id;
    });
    if (spacer) {
      startAddFromSpacer(spacer);
    }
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
    if (!isSpacer(task)) {
      startEdit(task);
    }
    return;
  }
  if (button.dataset.action === "delete") {
    var label = isSpacer(task) ? "空行" : "「" + task.name + "」";
    if (!window.confirm(label + "を削除しますか？")) {
      return;
    }
    api("/api/tasks/" + encodeURIComponent(taskId), { method: "DELETE" })
      .then(function () {
        closeTaskModal();
        return loadTasks(isSpacer(task) ? "空行を削除しました。" : "タスクを削除しました。");
      })
      .catch(function (error) {
        console.error(error);
        setStatus("削除に失敗しました: " + error.message);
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
  api("/api/tasks/" + encodeURIComponent(removeBtn.dataset.removeId), { method: "DELETE" })
    .then(function () {
      return loadTasks("空行を削除しました。");
    })
    .catch(function (error) {
      console.error(error);
      setStatus("削除に失敗しました: " + error.message);
    });
});

loadTasks("タスクバーをドラッグして日程を、ハンドルで進捗を変えられます。変更は保存されます。").catch(function (error) {
  console.error("ガントチャートのタスク取得に失敗しました:", error);
  loadingElement.hidden = true;
  setStatus("タスクを読み込めませんでした。サーバーが起動しているか確認してください。");
});
