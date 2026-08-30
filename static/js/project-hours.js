/* 案件の工数。年と月の計画／実績 */

var projectHoursBoard = null;
var projectHoursLoadedFor = "";

function projectHoursMonthKey(year, month) {
  return year + "-" + String(month).padStart(2, "0");
}

function projectHoursYearFromIso(value) {
  var match = String(value || "").match(/^(\d{4})-/);
  return match ? Number(match[1]) : null;
}

function projectHoursYears(project) {
  var todayYear = Number(localToday().slice(0, 4));
  var startYear = projectHoursYearFromIso(project && project.start);
  var endYear = projectHoursYearFromIso(project && project.end);
  var from;
  var to;
  if (!startYear && !endYear) {
    from = todayYear;
    to = todayYear + 1;
  } else if (!startYear) {
    from = Math.min(endYear, todayYear);
    to = Math.max(endYear, todayYear);
  } else if (!endYear) {
    from = Math.min(startYear, todayYear);
    to = Math.max(startYear, todayYear);
  } else {
    from = Math.min(startYear, endYear);
    to = Math.max(startYear, endYear);
  }
  var years = [];
  var year;
  for (year = from; year <= to; year += 1) {
    years.push(year);
  }
  return years;
}

function projectHoursUserById(userId) {
  var users = (projectHoursBoard && projectHoursBoard.users) || [];
  var i;
  for (i = 0; i < users.length; i += 1) {
    if (users[i].id === userId) {
      return users[i];
    }
  }
  return null;
}

function projectHoursFindPlan(userId, monthKey) {
  var rows = (projectHoursBoard && projectHoursBoard.effort_user_plans) || [];
  var found = rows.find(function (row) {
    return row.project_id === currentProjectId && row.user_id === userId && row.month === monthKey;
  });
  return found ? found.hours : null;
}

function projectHoursIsAssigned(userId, years) {
  var rows = (projectHoursBoard && projectHoursBoard.project_assignments) || [];
  return rows.some(function (row) {
    if (row.project_id !== currentProjectId || row.user_id !== userId) {
      return false;
    }
    var year = Number(String(row.month || "").slice(0, 4));
    return years.indexOf(year) !== -1;
  });
}

function projectHoursVisibleUsers(years) {
  var users = ((projectHoursBoard && projectHoursBoard.users) || []).slice();
  return users.filter(function (user) {
    return projectHoursIsAssigned(user.id, years);
  });
}

function projectHoursRealTaskIds() {
  var taskIds = {};
  ((projectHoursBoard && projectHoursBoard.projects) || []).forEach(function (project) {
    if (project.id !== currentProjectId) {
      return;
    }
    (project.tasks || []).forEach(function (task) {
      if (isSpacer(task) || isOff(task)) {
        return;
      }
      taskIds[task.id] = true;
    });
  });
  return taskIds;
}

function projectHoursActual(userId, monthKey) {
  if (!projectHoursBoard) {
    return null;
  }
  var year = Number(monthKey.slice(0, 4));
  var month = Number(monthKey.slice(5, 7));
  var range = effortMonthRange(year, month);
  var taskIds = projectHoursRealTaskIds();
  var total = 0;
  var any = false;
  (projectHoursBoard.effort || []).forEach(function (row) {
    if ((row.user_id || "") !== userId) {
      return;
    }
    if (!taskIds[row.task_id]) {
      return;
    }
    if (row.date < range.from || row.date > range.to) {
      return;
    }
    any = true;
    total += Number(row.hours) || 0;
  });
  return any ? total : null;
}

function renderProjectHoursCell(td) {
  var user = projectHoursUserById(td.getAttribute("data-user-id"));
  var year = Number(td.getAttribute("data-year"));
  var month = Number(td.getAttribute("data-month"));
  var kind = td.getAttribute("data-kind");
  var monthKey = projectHoursMonthKey(year, month);
  var value = kind === "actual"
    ? projectHoursActual(td.getAttribute("data-user-id"), monthKey)
    : projectHoursFindPlan(td.getAttribute("data-user-id"), monthKey);
  td.textContent = "";
  var hours = document.createElement("span");
  hours.className = "mh-hours";
  if (value != null) {
    hours.textContent = typeof formatHours === "function" ? formatHours(value) : String(value);
  } else {
    hours.classList.add("tbl-unset");
  }
  td.appendChild(hours);
  if (user && kind === "plan") {
    td.setAttribute("aria-label", user.name + "の" + year + "年" + month + "月の計画");
  } else if (user && kind === "actual") {
    td.setAttribute("aria-label", user.name + "の" + year + "年" + month + "月の実績");
  }
}

function saveProjectHoursPlan(userId, monthKey, hours) {
  setStatus("保存中…", "busy");
  return api("/api/effort-user-plans", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project_id: currentProjectId,
      user_id: userId,
      month: monthKey,
      hours: hours
    })
  })
    .then(function () {
      return loadProjectHoursBoard();
    })
    .then(function () {
      drawProjectHoursTable();
      if (typeof maybeRefreshPersonAlloc === "function") {
        maybeRefreshPersonAlloc();
      }
    });
}

function makeProjectHoursEditable(td) {
  if (td.classList.contains("is-editing")) {
    return;
  }
  var user = projectHoursUserById(td.getAttribute("data-user-id"));
  var year = Number(td.getAttribute("data-year"));
  var month = Number(td.getAttribute("data-month"));
  var monthKey = projectHoursMonthKey(year, month);
  var current = projectHoursFindPlan(td.getAttribute("data-user-id"), monthKey);
  if (!user || user.active === false || td.getAttribute("data-kind") !== "plan") {
    return;
  }
  td.classList.add("is-editing");
  td.textContent = "";
  var committed = false;
  var input = document.createElement("input");
  input.type = "number";
  input.min = "0";
  input.max = "10000";
  input.step = "0.25";
  input.className = "tbl-input";
  if (current != null) {
    input.value = String(current);
  }
  input.setAttribute("aria-label", user.name + "の" + year + "年" + month + "月の計画");
  td.appendChild(input);
  input.focus();
  input.select();

  function finish() {
    td.classList.remove("is-editing");
    renderProjectHoursCell(td);
  }

  function confirmEdit() {
    if (committed) {
      return;
    }
    committed = true;
    var parsed = parseProjectPlanHours(input.value.trim());
    if (parsed === false) {
      committed = false;
      setStatus("0〜10000の0.25刻みで入れてください。", "error");
      input.focus();
      return;
    }
    if (parsed === current || (parsed == null && current == null)) {
      finish();
      return;
    }
    saveProjectHoursPlan(user.id, monthKey, parsed)
      .then(function () {
        setStatus(parsed == null ? "計画を外しました。" : "計画を保存しました。");
      })
      .catch(function (error) {
        console.error(error);
        finish();
        setStatus(error.message || "保存できませんでした。", "error");
      });
  }

  function cancelEdit() {
    if (committed) {
      return;
    }
    committed = true;
    finish();
  }

  input.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      confirmEdit();
    } else if (event.key === "Escape") {
      cancelEdit();
    }
  });
  input.addEventListener("blur", confirmEdit);
}

function drawProjectHoursTable() {
  var table = document.getElementById("project-hours-table");
  var scroll = document.getElementById("project-hours-scroll");
  if (!table) {
    return;
  }
  var savedLeft = scroll ? scroll.scrollLeft : 0;
  var years = projectHoursYears(currentProject());
  var visibleUsers = projectHoursVisibleUsers(years);
  var empty = document.getElementById("project-hours-empty");
  if (empty) {
    empty.hidden = visibleUsers.length > 0;
  }
  if (scroll) {
    scroll.hidden = visibleUsers.length === 0;
  }
  if (!visibleUsers.length) {
    table.innerHTML = "";
    return;
  }
  var currentMonth = localToday().slice(0, 7);
  var yearRow = document.createElement("tr");
  var monthRow = document.createElement("tr");
  var personHead = document.createElement("th");
  personHead.className = "col-person";
  personHead.rowSpan = 2;
  personHead.textContent = "人";
  yearRow.appendChild(personHead);
  var kindHead = document.createElement("th");
  kindHead.className = "col-kind";
  kindHead.rowSpan = 2;
  kindHead.textContent = "区分";
  yearRow.appendChild(kindHead);
  years.forEach(function (year) {
    var th = document.createElement("th");
    th.colSpan = 12;
    th.textContent = String(year);
    var hint = document.createElement("span");
    hint.className = "tbl-edit-hint";
    hint.textContent = "✎";
    th.appendChild(hint);
    yearRow.appendChild(th);
    var month;
    for (month = 1; month <= 12; month += 1) {
      var monthTh = document.createElement("th");
      monthTh.className = "col-month";
      if (projectHoursMonthKey(year, month) === currentMonth) {
        monthTh.classList.add("is-current");
      }
      monthTh.textContent = String(month);
      monthRow.appendChild(monthTh);
    }
  });
  var thead = document.createElement("thead");
  thead.appendChild(yearRow);
  thead.appendChild(monthRow);
  var tbody = document.createElement("tbody");
  visibleUsers.forEach(function (user) {
    ["plan", "actual"].forEach(function (kind) {
      var tr = document.createElement("tr");
      tr.className = kind === "plan" ? "row-plan" : "row-actual is-actual";
      if (kind === "plan") {
        var name = document.createElement("th");
        name.className = "col-person tbl-cell-readonly";
        name.scope = "rowgroup";
        name.rowSpan = 2;
        name.textContent = user.name;
        tr.appendChild(name);
      }
      var kindCell = document.createElement("th");
      kindCell.className = "col-kind tbl-cell-readonly";
      kindCell.scope = "row";
      kindCell.textContent = kind === "plan" ? "計画" : "実績";
      tr.appendChild(kindCell);
      years.forEach(function (year) {
        var month;
        for (month = 1; month <= 12; month += 1) {
          var td = document.createElement("td");
          td.className = "col-month";
          td.setAttribute("data-user-id", user.id);
          td.setAttribute("data-year", String(year));
          td.setAttribute("data-month", String(month));
          td.setAttribute("data-kind", kind);
          if (kind === "plan" && user.active !== false) {
            td.classList.add("tbl-cell-editable");
            td.setAttribute("title", "クリックして編集");
          } else {
            td.classList.add("tbl-cell-readonly");
          }
          renderProjectHoursCell(td);
          tr.appendChild(td);
        }
      });
      tbody.appendChild(tr);
    });
  });
  table.innerHTML = "";
  table.appendChild(thead);
  table.appendChild(tbody);
  if (scroll) {
    scroll.scrollLeft = savedLeft;
  }
}

function loadProjectHoursBoard() {
  var years = projectHoursYears(currentProject());
  var from = years[0] + "-01-01";
  var to = years[years.length - 1] + "-12-31";
  return api("/api/effort?from=" + encodeURIComponent(from) + "&to=" + encodeURIComponent(to))
    .then(function (data) {
      projectHoursBoard = data;
      projectHoursLoadedFor = currentProjectId;
    });
}

function renderProjectHours() {
  var loading = document.getElementById("project-hours-loading");
  if (!currentProjectId) {
    projectHoursBoard = null;
    projectHoursLoadedFor = "";
    drawProjectHoursTable();
    if (loading) {
      loading.hidden = true;
    }
    return;
  }
  if (loading && projectHoursLoadedFor !== currentProjectId) {
    loading.hidden = false;
  }
  loadProjectHoursBoard()
    .then(function () {
      if (loading) {
        loading.hidden = true;
      }
      drawProjectHoursTable();
    })
    .catch(function (error) {
      console.error(error);
      if (loading) {
        loading.hidden = true;
      }
      setStatus("工数を読み込めませんでした。", "error");
    });
}

(function bindProjectHours() {
  var table = document.getElementById("project-hours-table");
  if (!table) {
    return;
  }
  table.addEventListener("click", function (event) {
    var td = event.target.closest("td.tbl-cell-editable");
    if (!td || td.classList.contains("is-editing")) {
      return;
    }
    makeProjectHoursEditable(td);
  });
})();
