/* タスク一覧 */

function taskNameById(taskId) {
  var found = tasks.find(function (task) {
    return task.id === taskId;
  });
  return found ? found.name : taskId;
}

function renderTable() {
  tableBody.innerHTML = "";
  tasks.forEach(function (task, index) {
    if (isSpacer(task) || isOff(task)) {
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
      '<td><span class="task-color-dot" style="background:' + escapeHtml(taskColorMeta(task.color).swatch) + '" title="' + escapeHtml(taskColorMeta(task.color).label) + '"></span></td>' +
      "<td>" + escapeHtml(task.assignee || "") + "</td>" +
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
