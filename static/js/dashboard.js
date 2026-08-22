/* ダッシュボード */

function setDashStatus(message, kind) {
  dashStatus.textContent = message || "";
  dashStatus.classList.remove("is-busy", "is-error");
  if (kind === "busy") {
    dashStatus.classList.add("is-busy");
  } else if (kind === "error") {
    dashStatus.classList.add("is-error");
  }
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
  var work = (project.tasks || []).filter(function (task) {
    return !isSpacer(task) && !isOff(task);
  });
  var today = localToday();
  var overdue = 0;
  var remaining = 0;
  var todayActive = 0;
  var weight = 0;
  var weighted = 0;
  var minStart = null;
  var maxEnd = null;
  work.forEach(function (task) {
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
    taskCount: work.length,
    tasks: work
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
