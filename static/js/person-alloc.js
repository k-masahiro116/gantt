/* 人別割当 */

var PERSON_ALLOC_STORAGE_KEY = "gantt.personAllocOpen";
var personAllocYear = null;
var personAllocMonth = null;
var personAllocBoard = null;
var personAllocToggle = document.getElementById("person-alloc-toggle");
var personAllocLoading = document.getElementById("person-alloc-loading");
var personAllocTableWrap = document.getElementById("person-alloc-table-wrap");
var personAllocFoot = document.getElementById("person-alloc-foot");
var personAllocProjectPlanEl = document.getElementById("person-alloc-project-plan");
var personAllocMonthLabel = document.getElementById("person-alloc-month-label");

function isPersonAllocOpen() {
  return pageGantt && pageGantt.getAttribute("data-person-alloc") === "open";
}

function applyPersonAllocPane(open) {
  if (!pageGantt) {
    return;
  }
  pageGantt.setAttribute("data-person-alloc", open ? "open" : "closed");
  if (personAllocToggle) {
    personAllocToggle.setAttribute("aria-pressed", open ? "true" : "false");
    personAllocToggle.setAttribute("aria-expanded", open ? "true" : "false");
  }
}

function readPersonAllocOpen() {
  return window.localStorage.getItem(PERSON_ALLOC_STORAGE_KEY) === "1";
}

function persistPersonAllocOpen(open) {
  window.localStorage.setItem(PERSON_ALLOC_STORAGE_KEY, open ? "1" : "0");
}

function resetPersonAllocMonthToToday() {
  var parts = localToday().split("-").map(Number);
  personAllocYear = parts[0];
  personAllocMonth = parts[1];
}

function ensurePersonAllocMonth() {
  if (!personAllocYear || !personAllocMonth) {
    resetPersonAllocMonthToToday();
  }
}

function personAllocMonthKey() {
  ensurePersonAllocMonth();
  return personAllocYear + "-" + String(personAllocMonth).padStart(2, "0");
}

function shiftPersonAllocMonth(delta) {
  ensurePersonAllocMonth();
  personAllocMonth += delta;
  if (personAllocMonth < 1) {
    personAllocMonth = 12;
    personAllocYear -= 1;
  } else if (personAllocMonth > 12) {
    personAllocMonth = 1;
    personAllocYear += 1;
  }
}

function closePersonAllocForTimeline() {
  if (!isPersonAllocOpen()) {
    return;
  }
  applyPersonAllocPane(false);
  persistPersonAllocOpen(false);
}

function openPersonAllocExclusive() {
  if (typeof isTimelineOpen === "function" && isTimelineOpen()) {
    applyTimelinePane(false);
    persistTimelineOpen(false);
  }
  applyPersonAllocPane(true);
  persistPersonAllocOpen(true);
  loadPersonAllocBoard();
}

function restoreWorkspacePanes() {
  resetPersonAllocMonthToToday();
  var allocOpen = readPersonAllocOpen();
  var timelineOpen = readTimelineOpen();
  if (allocOpen && timelineOpen) {
    timelineOpen = false;
    persistTimelineOpen(false);
  }
  applyPersonAllocPane(allocOpen);
  applyTimelinePane(timelineOpen);
}

function personAllocFindHours(userId) {
  var month = personAllocMonthKey();
  var rows = (personAllocBoard && personAllocBoard.effort_user_plans) || [];
  var found = rows.find(function (row) {
    return row.project_id === currentProjectId && row.user_id === userId && row.month === month;
  });
  return found ? found.hours : null;
}

function personAllocProjectPlanHours() {
  var month = personAllocMonthKey();
  var rows = (personAllocBoard && personAllocBoard.effort_project_plans) || [];
  var found = rows.find(function (row) {
    return row.project_id === currentProjectId && row.month === month;
  });
  return found ? found.hours : null;
}

function personAllocActualHours(userId) {
  if (!personAllocBoard) {
    return 0;
  }
  var range = effortMonthRange(personAllocYear, personAllocMonth);
  var taskIds = {};
  (personAllocBoard.projects || []).forEach(function (project) {
    if (project.id !== currentProjectId) {
      return;
    }
    (project.tasks || []).forEach(function (task) {
      taskIds[task.id] = true;
    });
  });
  var total = 0;
  (personAllocBoard.effort || []).forEach(function (row) {
    if ((row.user_id || "") !== userId) {
      return;
    }
    if (!taskIds[row.task_id]) {
      return;
    }
    if (row.date < range.from || row.date > range.to) {
      return;
    }
    total += Number(row.hours) || 0;
  });
  return total;
}

function personAllocIsAssigned(userId) {
  var month = personAllocMonthKey();
  var rows = (personAllocBoard && personAllocBoard.project_assignments) || [];
  return rows.some(function (row) {
    return row.project_id === currentProjectId && row.user_id === userId && row.month === month;
  });
}

function personAllocVisibleUsers() {
  var users = ((personAllocBoard && personAllocBoard.users) || []).slice();
  return users.filter(function (user) {
    return personAllocIsAssigned(user.id);
  });
}

function renderPersonAlloc() {
  if (!personAllocMonthLabel) {
    return;
  }
  ensurePersonAllocMonth();
  personAllocMonthLabel.textContent = personAllocYear + "年 " + personAllocMonth + "月";
  var projectPlan = personAllocProjectPlanHours();
  var hasProjectPlan = projectPlan != null;
  personAllocProjectPlanEl.textContent =
    "案件計画  " + (hasProjectPlan ? formatHours(projectPlan) + " H" : "未設定");
  if (!personAllocBoard) {
    personAllocLoading.hidden = false;
    personAllocTableWrap.innerHTML = "";
    personAllocFoot.textContent = "";
    var loadingEmpty = document.getElementById("person-alloc-empty");
    if (loadingEmpty) {
      loadingEmpty.hidden = true;
    }
    return;
  }
  personAllocLoading.hidden = true;
  personAllocTableWrap.innerHTML = "";
  var empty = document.getElementById("person-alloc-empty");
  var visibleUsers = personAllocVisibleUsers();
  if (empty) {
    empty.hidden = visibleUsers.length > 0;
  }
  if (!visibleUsers.length) {
    personAllocFoot.textContent =
      "割当合計 未設定　案件計画 " +
      (hasProjectPlan ? formatHours(projectPlan) + " H" : "未設定") +
      "　実績 0 H";
    return;
  }
  var table = document.createElement("table");
  table.className = "person-alloc-table";
  table.innerHTML =
    "<thead><tr>" +
    '<th class="col-person">人</th>' +
    '<th class="num">割当</th><th class="num">実績</th><th class="num">差</th>' +
    "</tr></thead>";
  var tbody = document.createElement("tbody");
  var assignTotal = 0;
  var actualTotal = 0;
  var anyAssign = false;
  visibleUsers.forEach(function (user) {
    var assigned = personAllocFindHours(user.id);
    var hasAssign = assigned != null;
    if (hasAssign) {
      assignTotal += assigned;
      anyAssign = true;
    }
    var actual = personAllocActualHours(user.id);
    actualTotal += actual;
    var tr = document.createElement("tr");
    var nameTd = document.createElement("td");
    nameTd.className = "col-person";
    nameTd.textContent = user.name;
    if (user.active === false) {
      var stopped = document.createElement("span");
      stopped.className = "person-alloc-stopped";
      stopped.textContent = "停止";
      nameTd.appendChild(stopped);
    }
    var assignTd = document.createElement("td");
    assignTd.className = "num";
    if (user.active === false) {
      assignTd.textContent = hasAssign ? formatHours(assigned) : "未設定";
    } else {
      var input = document.createElement("input");
      input.type = "text";
      input.inputMode = "decimal";
      input.autocomplete = "off";
      input.placeholder = "未設定";
      input.setAttribute(
        "aria-label",
        user.name + " の " + personAllocYear + "年" + personAllocMonth + "月の割当"
      );
      if (hasAssign) {
        input.value = String(assigned);
      }
      input.addEventListener("change", function () {
        var parsed = parseProjectPlanHours(input.value);
        if (parsed === false) {
          setStatus("時間は 0 から 10000 の 0.25 刻みで入力してください。", "error");
          input.value = hasAssign ? String(assigned) : "";
          return;
        }
        savePersonAlloc(user.id, parsed);
      });
      assignTd.appendChild(input);
    }
    var actualTd = document.createElement("td");
    actualTd.className = "num";
    actualTd.textContent = formatHours(actual);
    var deltaTd = document.createElement("td");
    deltaTd.className = "num";
    deltaTd.textContent = formatDelta(actual, assigned || 0, hasAssign);
    tr.appendChild(nameTd);
    tr.appendChild(assignTd);
    tr.appendChild(actualTd);
    tr.appendChild(deltaTd);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  personAllocTableWrap.appendChild(table);
  personAllocFoot.textContent =
    "割当合計 " +
    (anyAssign ? formatHours(assignTotal) + " H" : "未設定") +
    "　案件計画 " +
    (hasProjectPlan ? formatHours(projectPlan) + " H" : "未設定") +
    "　実績 " +
    formatHours(actualTotal) +
    " H";
}

function loadPersonAllocBoard() {
  if (!isPersonAllocOpen()) {
    return Promise.resolve();
  }
  if (personAllocLoading) {
    personAllocLoading.hidden = false;
  }
  if (personAllocTableWrap) {
    personAllocTableWrap.innerHTML = "";
  }
  var empty = document.getElementById("person-alloc-empty");
  if (empty) {
    empty.hidden = true;
  }
  if (personAllocFoot) {
    personAllocFoot.textContent = "";
  }
  return api("/api/effort")
    .then(function (data) {
      personAllocBoard = data;
      renderPersonAlloc();
    })
    .catch(function (error) {
      console.error(error);
      if (personAllocLoading) {
        personAllocLoading.hidden = true;
      }
      setStatus("人別割当を読み込めませんでした。", "error");
    });
}

function savePersonAlloc(userId, hours) {
  setStatus("保存中…", "busy");
  return api("/api/effort-user-plans", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project_id: currentProjectId,
      user_id: userId,
      month: personAllocMonthKey(),
      hours: hours
    })
  })
    .then(function () {
      return loadPersonAllocBoard();
    })
    .then(function () {
      setStatus("保存しました。");
    })
    .catch(function (error) {
      setStatus(error.message || "保存できませんでした。", "error");
      return loadPersonAllocBoard();
    });
}

function maybeRefreshPersonAlloc() {
  if (isPersonAllocOpen()) {
    loadPersonAllocBoard();
  }
}

(function bindPersonAlloc() {
  if (!personAllocToggle) {
    return;
  }
  personAllocToggle.addEventListener("click", function () {
    if (isPersonAllocOpen()) {
      applyPersonAllocPane(false);
      persistPersonAllocOpen(false);
      return;
    }
    openPersonAllocExclusive();
  });
  document.getElementById("person-alloc-prev").addEventListener("click", function () {
    shiftPersonAllocMonth(-1);
    renderPersonAlloc();
  });
  document.getElementById("person-alloc-next").addEventListener("click", function () {
    shiftPersonAllocMonth(1);
    renderPersonAlloc();
  });
  document.getElementById("person-alloc-this-month").addEventListener("click", function () {
    resetPersonAllocMonthToToday();
    renderPersonAlloc();
  });
})();
