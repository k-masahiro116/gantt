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
    closed: Boolean(project.closed),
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
        assignee: task.assignee || "",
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

function formatShortDate(iso) {
  var parts = String(iso || "").split("-");
  if (parts.length < 3) {
    return iso || "";
  }
  return Number(parts[1]) + "/" + Number(parts[2]);
}

function weekRange(iso) {
  var parts = String(iso).split("-").map(Number);
  var date = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  var dow = date.getDay();
  var toMonday = dow === 0 ? -6 : 1 - dow;
  var monday = new Date(date);
  monday.setDate(date.getDate() + toMonday);
  var sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { from: formatDate(monday), to: formatDate(sunday) };
}

function collectWorkItems(summaries) {
  var items = [];
  summaries.forEach(function (summary) {
    summary.tasks.forEach(function (task) {
      items.push({
        projectId: summary.id,
        projectName: summary.name,
        name: task.name,
        start: task.start,
        end: task.end,
        progress: Number(task.progress) || 0
      });
    });
  });
  return items;
}

function collectStatusMix(items) {
  var mix = { todo: 0, doing: 0, done: 0 };
  items.forEach(function (item) {
    if (item.progress >= 100) {
      mix.done += 1;
    } else if (item.progress <= 0) {
      mix.todo += 1;
    } else {
      mix.doing += 1;
    }
  });
  return mix;
}

function collectWeekDue(items, week) {
  return items.filter(function (item) {
    return item.progress < 100 && item.end >= week.from && item.end <= week.to;
  }).sort(function (a, b) {
    return a.end < b.end ? -1 : a.end > b.end ? 1 : 0;
  });
}

function collectUpcoming(items, today) {
  return items.filter(function (item) {
    return item.progress < 100 && item.end >= today;
  }).sort(function (a, b) {
    return a.end < b.end ? -1 : a.end > b.end ? 1 : 0;
  }).slice(0, 6);
}

function renderDashSideList(listEl, emptyEl, items) {
  listEl.innerHTML = "";
  if (!items.length) {
    emptyEl.hidden = false;
    listEl.hidden = true;
    return;
  }
  emptyEl.hidden = true;
  listEl.hidden = false;
  items.forEach(function (item) {
    var li = document.createElement("li");
    li.innerHTML =
      '<a href="' + projectPath(item.projectId) + '" data-nav>' +
      '<div class="dash-side-row">' +
      '<span class="name">' + escapeHtml(item.name) + "</span>" +
      '<span class="project">' + escapeHtml(item.projectName) + "</span>" +
      '<span class="when">' + escapeHtml(formatShortDate(item.end)) + "</span>" +
      "</div></a>";
    listEl.appendChild(li);
  });
}

function renderStatusMix(mix) {
  var host = document.getElementById("dash-status-mix");
  var total = mix.todo + mix.doing + mix.done;
  var rows = [
    { key: "todo", label: "未着手", count: mix.todo, cls: "is-todo" },
    { key: "doing", label: "対応中", count: mix.doing, cls: "" },
    { key: "done", label: "完了", count: mix.done, cls: "is-done" }
  ];
  host.innerHTML = "";
  var list = document.createElement("dl");
  list.className = "dash-mix";
  rows.forEach(function (row) {
    var wrap = document.createElement("div");
    wrap.className = "dash-mix-row";
    var pct = total ? Math.round((row.count / total) * 100) : 0;
    wrap.innerHTML =
      "<dt>" + row.label + "</dt>" +
      '<div class="dash-mix-track" aria-hidden="true"><div class="dash-mix-fill ' + row.cls +
      '" style="width:' + pct + '%"></div></div>' +
      "<dd>" + row.count + "</dd>";
    list.appendChild(wrap);
  });
  host.appendChild(list);
}

function renderProjectSpan(summaries, today) {
  var host = document.getElementById("dash-span");
  var empty = document.getElementById("dash-span-empty");
  var dated = summaries.filter(function (summary) {
    return summary.start && summary.end;
  });
  host.innerHTML = "";
  if (!dated.length) {
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  var minStart = dated.reduce(function (min, summary) {
    return summary.start < min ? summary.start : min;
  }, dated[0].start);
  var maxEnd = dated.reduce(function (max, summary) {
    return summary.end > max ? summary.end : max;
  }, dated[0].end);
  if (today < minStart) {
    minStart = today;
  }
  if (today > maxEnd) {
    maxEnd = today;
  }
  function localMs(iso) {
    var parts = String(iso).split("-").map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1).getTime();
  }
  var startMs = localMs(minStart);
  var endMs = localMs(maxEnd);
  var span = Math.max(endMs - startMs, 86400000);
  function pct(iso) {
    return ((localMs(iso) - startMs) / span) * 100;
  }
  var wrap = document.createElement("div");
  wrap.className = "dash-span";
  dated.forEach(function (summary) {
    var left = pct(summary.start);
    var right = pct(summary.end);
    var width = Math.max(right - left, 2);
    var row = document.createElement("div");
    row.className = "dash-span-row";
    row.innerHTML =
      '<div class="dash-span-name">' + escapeHtml(summary.name) + "</div>" +
      '<div class="dash-span-track" aria-hidden="true">' +
      '<span class="dash-span-bar" style="left:' + left + "%;width:" + width + '%"></span>' +
      '<span class="dash-span-today" style="left:' + pct(today) + '%"></span>' +
      "</div>";
    wrap.appendChild(row);
  });
  var axis = document.createElement("div");
  axis.className = "dash-span-axis";
  axis.innerHTML =
    "<span>" + escapeHtml(formatShortDate(minStart)) + "</span>" +
    "<span>今日 " + escapeHtml(formatShortDate(today)) + "</span>" +
    "<span>" + escapeHtml(formatShortDate(maxEnd)) + "</span>";
  wrap.appendChild(axis);
  host.appendChild(wrap);
}

function renderDashboard(payload) {
  var all = (payload.projects || []).map(summarizeProject);
  var summaries = all.filter(function (summary) {
    return !summary.closed;
  });
  dashTodayLabel.textContent = formatTodayLabel(localToday());
  if (!all.length) {
    dashEmpty.hidden = false;
    dashContent.hidden = true;
    return;
  }
  dashEmpty.hidden = true;
  dashContent.hidden = false;
  var overdueTotal = 0;
  var todayTotal = 0;
  var progressWeight = 0;
  var progressWeighted = 0;
  summaries.forEach(function (summary) {
    overdueTotal += summary.overdue;
    todayTotal += summary.todayActive;
    if (summary.progress != null && summary.taskCount) {
      progressWeight += summary.taskCount;
      progressWeighted += summary.progress * summary.taskCount;
    }
  });
  document.getElementById("dash-count-projects").textContent = String(summaries.length);
  document.getElementById("dash-count-overdue").textContent = String(overdueTotal);
  document.getElementById("dash-count-today").textContent = String(todayTotal);
  document.getElementById("dash-count-progress").textContent = progressWeight
    ? Math.round(progressWeighted / progressWeight) + "%"
    : "—";

  var today = localToday();
  var workItems = collectWorkItems(summaries);
  renderStatusMix(collectStatusMix(workItems));
  renderDashSideList(
    document.getElementById("dash-week-due"),
    document.getElementById("dash-week-empty"),
    collectWeekDue(workItems, weekRange(today))
  );
  renderDashSideList(
    document.getElementById("dash-upcoming"),
    document.getElementById("dash-upcoming-empty"),
    collectUpcoming(workItems, today)
  );
  renderProjectSpan(summaries, today);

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
        (item.assignee ? '<span class="assignee">' + escapeHtml(item.assignee) + "</span>" : "") +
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

function dashDateOff(dateStr, daysOff) {
  return (daysOff || []).some(function (item) {
    return item.start <= dateStr && dateStr <= item.end;
  });
}

function dashEffortBlocked(dateStr, holidays, daysOff) {
  var parts = String(dateStr).split("-");
  var dow = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getDay();
  if (dow === 0 || dow === 6) {
    return true;
  }
  if (holidays && holidays[dateStr]) {
    return true;
  }
  return dashDateOff(dateStr, daysOff);
}

function dashWorkdayCount(year, month, holidays, daysOff) {
  var last = new Date(year, month, 0).getDate();
  var count = 0;
  for (var day = 1; day <= last; day += 1) {
    if (!dashEffortBlocked(toDateStr(year, month, day), holidays, daysOff)) {
      count += 1;
    }
  }
  return count;
}

function renderDashEffort(data, year, month) {
  var hoursEl = document.getElementById("dash-effort-hours");
  var capEl = document.getElementById("dash-effort-capacity");
  if (!hoursEl || !capEl) {
    return;
  }
  if (!data) {
    hoursEl.textContent = "—";
    capEl.textContent = "—";
    return;
  }
  var range = {
    from: toDateStr(year, month, 1),
    to: toDateStr(year, month, new Date(year, month, 0).getDate())
  };
  var hours = 0;
  (data.effort || []).forEach(function (row) {
    if (row.date < range.from || row.date > range.to) {
      return;
    }
    hours += Number(row.hours) || 0;
  });
  var daysOff = [];
  (data.projects || []).forEach(function (project) {
    (project.days_off || []).forEach(function (item) {
      daysOff.push(item);
    });
  });
  var people = (data.users || []).filter(function (user) {
    return user.active !== false;
  }).length;
  if (!people) {
    people = 1;
  }
  var capacity = dashWorkdayCount(year, month, data.holidays || {}, daysOff) * 7 * people;
  hoursEl.textContent = String(Number(hours)) + " H";
  capEl.textContent = String(Number(capacity)) + " H";
}

function loadDashEffort() {
  var today = localToday();
  var parts = today.split("-");
  var year = Number(parts[0]);
  var month = Number(parts[1]);
  var last = new Date(year, month, 0).getDate();
  return api("/api/effort?from=" + toDateStr(year, month, 1) + "&to=" + toDateStr(year, month, last))
    .then(function (data) {
      renderDashEffort(data, year, month);
    })
    .catch(function (error) {
      console.error(error);
      renderDashEffort(null, year, month);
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
      return loadDashEffort();
    })
    .catch(function (error) {
      console.error(error);
      setDashStatus("読み込めませんでした。サーバーが起動しているか確認してください。", "error");
    });
}
