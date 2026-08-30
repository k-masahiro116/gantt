/* タスク追加・編集モーダルと詳細バブル */

function syncStatusPreview() {
  var preview = document.getElementById("task-status-preview");
  if (!preview) {
    return;
  }
  var label = taskStatusLabel({ progress: document.getElementById("task-progress").value });
  preview.setAttribute("data-status", label);
  preview.textContent = label;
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
  var options = workTasks().filter(function (task) {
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
  suppressTaskModalBackdrop = true;
  window.setTimeout(function () {
    if (!taskModal.open) {
      taskModal.showModal();
    }
    var nameInput = document.getElementById("task-name");
    if (nameInput) {
      nameInput.focus();
    }
    window.setTimeout(function () {
      suppressTaskModalBackdrop = false;
    }, 200);
  }, 0);
}

function hideGanttPopup() {
  if (ganttInstance && typeof ganttInstance.hide_popup === "function") {
    ganttInstance.hide_popup();
  }
}

function hideTaskPopup() {
  if (taskPopup) {
    taskPopup.hidden = true;
  }
  hideGanttPopup();
}

function selectedTaskColor() {
  var checked = document.querySelector('#task-form input[name="task_color"]:checked');
  return checked ? checked.value : "";
}

function setTaskColor(token) {
  var wanted = String(token || "");
  var inputs = document.querySelectorAll('#task-form input[name="task_color"]');
  var matched = false;
  Array.prototype.forEach.call(inputs, function (input) {
    input.checked = input.value === wanted;
    if (input.checked) {
      matched = true;
    }
  });
  if (!matched && inputs[0]) {
    inputs[0].checked = true;
  }
}

function popupDetailHtml(task) {
  var overdueHtml = isOverdue(task) ? '<span class="overdue-badge">遅延</span>' : "";
  var details = escapeHtml(String(task.start || "—")) + " 〜 " + escapeHtml(String(task.end || "—"));
  details += "<br>進捗 " + escapeHtml(String(task.progress)) + "%";
  if (task.assignee) {
    details += "<br>担当 " + escapeHtml(task.assignee);
  }
  var color = taskColorMeta(task.color);
  if (color.token) {
    details += "<br>色 " + escapeHtml(color.label);
  }
  return {
    title: escapeHtml(task.name),
    subtitle: statusBadgeHtml(task) + overdueHtml,
    details: details
  };
}

function showTaskPopup(task, event) {
  if (!task || isSpacer(task) || !taskPopup) {
    return;
  }
  hideGanttPopup();
  var html = popupDetailHtml(task);
  taskPopup.dataset.taskId = task.id;
  taskPopupTitle.innerHTML = html.title;
  taskPopupSubtitle.innerHTML = html.subtitle;
  taskPopupDetails.innerHTML = html.details;
  taskPopup.hidden = false;
  var x = 16;
  var y = 16;
  if (event) {
    x = event.clientX + 10;
    y = event.clientY - 10;
  }
  var rect = taskPopup.getBoundingClientRect();
  var maxX = window.innerWidth - rect.width - 8;
  var maxY = window.innerHeight - rect.height - 8;
  taskPopup.style.left = Math.max(8, Math.min(x, maxX)) + "px";
  taskPopup.style.top = Math.max(8, Math.min(y, maxY)) + "px";
}

function startEditFromPopup(taskId) {
  var task = tasks.find(function (item) {
    return item.id === taskId;
  });
  hideTaskPopup();
  if (task && !isSpacer(task)) {
    startEdit(task);
  }
}

function closeTaskModal() {
  pendingInsertIndex = null;
  if (taskModal.open) {
    taskModal.close();
  }
}

function hideTaskEffortSummary() {
  var line = document.getElementById("task-effort-line");
  if (line) {
    line.hidden = true;
  }
}

function showTaskEffortSummary(taskId) {
  var line = document.getElementById("task-effort-line");
  var hoursEl = document.getElementById("task-effort-hours");
  if (!line || !hoursEl) {
    return;
  }
  hoursEl.textContent = "0";
  line.hidden = false;
  api("/api/effort").then(function (data) {
    var total = 0;
    (data.effort || []).forEach(function (row) {
      if (row.task_id === taskId && row.hours) {
        total += row.hours;
      }
    });
    hoursEl.textContent = String(Number(total));
  }).catch(function () {
    hoursEl.textContent = "—";
  });
}

function resetForm() {
  selectedId = null;
  editingOffId = null;
  pendingInsertIndex = null;
  hideTaskEffortSummary();
  form.reset();
  document.getElementById("task-id").value = "";
  setFormMode("task");
  var dates = defaultTaskDates();
  document.getElementById("task-start").value = dates.start;
  document.getElementById("task-end").value = dates.end;
  document.getElementById("task-progress").value = "0";
  setTaskColor("");
  syncStatusPreview();
  formHeading.textContent = "タスクを追加";
  saveButton.textContent = "追加";
  confirmedDepIds = [];
  fillDependencySelect(null);
  renderDepTags([]);
  closeDepPanel();
  renderTable();
}

function startAddAtIndex(index) {
  hideTaskPopup();
  resetForm();
  pendingInsertIndex = index;
  openTaskModal();
}

function startAddFromSpacer(task) {
  hideTaskPopup();
  hideTaskEffortSummary();
  pendingInsertIndex = null;
  selectedId = task.id;
  editingOffId = null;
  form.reset();
  setFormMode("task");
  document.getElementById("task-id").value = task.id;
  document.getElementById("task-name").value = "";
  document.getElementById("task-start").value = task.start || defaultTaskDates().start;
  document.getElementById("task-end").value = task.end || defaultTaskDates().end;
  document.getElementById("task-progress").value = "0";
  setTaskColor("");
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

function startEdit(task) {
  hideTaskPopup();
  pendingInsertIndex = null;
  selectedId = task.id;
  editingOffId = null;
  setFormMode("task");
  document.getElementById("task-id").value = task.id;
  document.getElementById("task-name").value = task.name;
  document.getElementById("task-start").value = task.start;
  document.getElementById("task-end").value = task.end;
  document.getElementById("task-progress").value = String(task.progress);
  document.getElementById("task-assignee").value = task.assignee || "";
  setTaskColor(task.color);
  syncStatusPreview();
  fillDependencySelect(task.id);
  setDependencySelection(task.dependencies);
  formHeading.textContent = "タスクを編集";
  saveButton.textContent = "更新";
  showTaskEffortSummary(task.id);
  renderTable();
  openTaskModal();
}
