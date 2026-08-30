/* サイドタイムライン */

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
        (task.assignee ? "　" + escapeHtml(task.assignee) : "") +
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
