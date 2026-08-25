/* 工数管理画面 */

var effortProjects = [];
var effortTasks = [];
var effortDaysOff = [];
var effortRows = [];
var effortPins = [];
var effortHolidays = {};
var effortYear = null;
var effortMonth = null;
var effortStatusTimer = null;
var effortAddStartPicker = null;
var effortAddEndPicker = null;
var EFFORT_ROUTINE_ID = "__routine__";

function isEffortPage() {
  return parseRoute().page === "effort";
}

function setEffortStatus(message, kind) {
  var el = document.getElementById("effort-status");
  if (!el) {
    return;
  }
  el.textContent = message || "";
  el.classList.remove("is-busy", "is-error");
  if (kind === "busy") {
    el.classList.add("is-busy");
  } else if (kind === "error") {
    el.classList.add("is-error");
  }
  window.clearTimeout(effortStatusTimer);
  if (message && kind !== "error" && kind !== "busy") {
    effortStatusTimer = window.setTimeout(function () {
      el.textContent = "";
      el.classList.remove("is-busy", "is-error");
    }, 2400);
  }
}

function formatHours(value) {
  return String(Number(value));
}

function effortSubtotalRow(plan, hours, hasPlan) {
  var tr = document.createElement("tr");
  tr.className = "effort-subtotal";
  var label = document.createElement("th");
  label.colSpan = 3;
  label.scope = "row";
  label.textContent = "小計";
  var planTd = document.createElement("td");
  planTd.className = "num task-plan";
  planTd.textContent = hasPlan ? formatHours(plan) : "未設定";
  var hourTd = document.createElement("td");
  hourTd.className = "num task-actual";
  hourTd.textContent = formatHours(hours);
  var deltaTd = document.createElement("td");
  deltaTd.className = "num";
  deltaTd.textContent = formatDelta(hours, plan, hasPlan);
  tr.appendChild(label);
  tr.appendChild(planTd);
  tr.appendChild(hourTd);
  tr.appendChild(deltaTd);
  return tr;
}

function formatDelta(actual, planned, hasPlan) {
  if (!hasPlan) {
    return "—";
  }
  var delta = actual - planned;
  if (delta > 0) {
    return "+" + formatHours(delta);
  }
  return formatHours(delta);
}

function effortToday() {
  return localToday();
}

function effortMonthKey(year, month) {
  return year + "-" + String(month).padStart(2, "0");
}

function effortMonthRange(year, month) {
  var last = new Date(year, month, 0).getDate();
  return { from: toDateStr(year, month, 1), to: toDateStr(year, month, last), last: last };
}

function ensureEffortMonth() {
  if (effortYear !== null && effortMonth !== null) {
    return;
  }
  var today = effortToday();
  var parts = today.split("-");
  effortYear = Number(parts[0]);
  effortMonth = Number(parts[1]);
}

function effortDaysOffCovering(dateStr) {
  return effortDaysOff.filter(function (item) {
    return item.start <= dateStr && dateStr <= item.end;
  });
}

function effortHasHolidayOff(dateStr) {
  return effortDaysOffCovering(dateStr).some(function (item) {
    return item.kind === "holiday";
  });
}

function effortHasLeaveOff(dateStr) {
  return effortDaysOffCovering(dateStr).some(function (item) {
    return item.kind === "leave";
  });
}

function effortFirstOffName(dateStr, kind) {
  var found = effortDaysOffCovering(dateStr).find(function (item) {
    return item.kind === kind;
  });
  if (found) {
    return found.name;
  }
  return kind === "holiday" ? "休日" : "休暇";
}

function isEffortNationalHoliday(dateStr) {
  return Boolean(effortHolidays[dateStr] || holidays[dateStr]);
}

function holidayName(dateStr) {
  return effortHolidays[dateStr] || holidays[dateStr] || "";
}

function isEffortWeekend(dateStr) {
  var dow = weekdayOf(dateStr);
  return dow === 0 || dow === 6;
}

function isEffortBlocked(dateStr) {
  return Boolean(dateStr) && (
    isEffortWeekend(dateStr) ||
    isEffortNationalHoliday(dateStr) ||
    effortHasHolidayOff(dateStr) ||
    effortHasLeaveOff(dateStr)
  );
}

function effortBlockReason(dateStr) {
  if (effortHasLeaveOff(dateStr)) {
    return effortFirstOffName(dateStr, "leave");
  }
  if (isEffortNationalHoliday(dateStr)) {
    return holidayName(dateStr);
  }
  if (effortHasHolidayOff(dateStr)) {
    return effortFirstOffName(dateStr, "holiday");
  }
  var dow = weekdayOf(dateStr);
  if (dow === 0) {
    return "日曜";
  }
  if (dow === 6) {
    return "土曜";
  }
  return "入力できない日";
}

function weekdayOf(dateStr) {
  var parts = String(dateStr).split("-");
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getDay();
}

function applyPlanDateTone(th, dateStr) {
  var dow = weekdayOf(dateStr);
  var isHoliday = isEffortNationalHoliday(dateStr) || effortHasHolidayOff(dateStr);
  if (isHoliday || dow === 0) {
    th.classList.add(isHoliday ? "effort-plan-date--holiday" : "effort-plan-date--sun");
    return;
  }
  if (effortHasLeaveOff(dateStr)) {
    th.classList.add("effort-plan-date--leave");
    return;
  }
  if (dow === 6) {
    th.classList.add("effort-plan-date--sat");
  }
}

function effortWorkdayCount(year, month) {
  var last = new Date(year, month, 0).getDate();
  var count = 0;
  for (var day = 1; day <= last; day += 1) {
    if (!isEffortBlocked(toDateStr(year, month, day))) {
      count += 1;
    }
  }
  return count;
}

function isEffortPinned(taskId, year, month) {
  var key = effortMonthKey(year, month);
  return effortPins.some(function (pin) {
    return pin.month === key && pin.task_id === taskId;
  });
}

function taskOverlaps(task, from, to) {
  if (!task || task.is_routine || !task.start || !task.end) {
    return false;
  }
  return task.start <= to && task.end >= from;
}

function effortVisibleTasks(range) {
  return effortTasks.filter(function (task) {
    if (isEffortPinned(task.id, effortYear, effortMonth)) {
      return true;
    }
    if (taskOverlaps(task, range.from, range.to)) {
      return true;
    }
    return effortRows.some(function (row) {
      return row.task_id === task.id && row.date >= range.from && row.date <= range.to &&
        (row.hours || row.planned);
    });
  });
}

function effortTableGroups() {
  var groups = effortProjects.slice();
  if (effortTasks.some(function (task) { return task.is_routine; })) {
    groups = groups.concat([{ id: EFFORT_ROUTINE_ID, name: "定型" }]);
  }
  return groups;
}

function effortUnassignedTasks() {
  return effortTasks.filter(function (task) {
    return !isEffortPinned(task.id, effortYear, effortMonth);
  });
}

function effortPinnedTasks(year, month) {
  var key = effortMonthKey(year, month);
  return effortTasks.filter(function (task) {
    return effortPins.some(function (pin) {
      return pin.month === key && pin.task_id === task.id;
    });
  });
}

function effortAssignedProjects(year, month) {
  var range = effortMonthRange(year, month);
  var pinned = effortPinnedTasks(year, month);
  var byProject = {};
  pinned.forEach(function (task) {
    if (!byProject[task.project_id]) {
      byProject[task.project_id] = { taskCount: 0, hours: 0 };
    }
    byProject[task.project_id].taskCount += 1;
  });
  effortRows.forEach(function (row) {
    if (row.date < range.from || row.date > range.to || !row.hours) {
      return;
    }
    if (!isEffortPinned(row.task_id, year, month)) {
      return;
    }
    var task = effortTasks.find(function (item) {
      return item.id === row.task_id;
    });
    if (!task || !byProject[task.project_id]) {
      return;
    }
    byProject[task.project_id].hours += Number(row.hours) || 0;
  });
  return effortProjects.filter(function (project) {
    return byProject[project.id];
  }).concat(
    byProject[EFFORT_ROUTINE_ID]
      ? [{ id: EFFORT_ROUTINE_ID, name: "定型", taskCount: byProject[EFFORT_ROUTINE_ID].taskCount, hours: byProject[EFFORT_ROUTINE_ID].hours }]
      : []
  ).map(function (project) {
    if (project.id === EFFORT_ROUTINE_ID) {
      return project;
    }
    return {
      id: project.id,
      name: project.name,
      taskCount: byProject[project.id].taskCount,
      hours: byProject[project.id].hours
    };
  });
}

function effortAssignedProjectCount(year, month) {
  return effortAssignedProjects(year, month).length;
}

function findEffortEntry(dateStr, taskId) {
  return effortRows.find(function (row) {
    return row.date === dateStr && row.task_id === taskId;
  });
}

function parseEffortHours(value) {
  if (value === "" || value == null) {
    return null;
  }
  var hours = Number(value);
  if (!(hours >= 0 && hours <= 24) || hours * 2 !== Math.round(hours * 2)) {
    return false;
  }
  return hours;
}

function effortCalendarKind() {
  return document.getElementById("effort-board").getAttribute("data-effort-view") === "planned"
    ? "planned"
    : "hours";
}

function effortRealTaskCount() {
  return effortTasks.length;
}

function applyEffortBoard(data) {
  effortHolidays = data.holidays && typeof data.holidays === "object" ? data.holidays : {};
  effortRows = Array.isArray(data.effort) ? data.effort : [];
  effortPins = Array.isArray(data.effort_pins) ? data.effort_pins : [];
  effortProjects = Array.isArray(data.projects) ? data.projects : [];
  effortTasks = [];
  effortDaysOff = [];
  effortProjects.forEach(function (project) {
    (project.tasks || []).forEach(function (task) {
      if (isSpacer(task) || isOff(task)) {
        return;
      }
      effortTasks.push(Object.assign({ project_id: project.id }, task));
    });
    (project.days_off || []).forEach(function (item) {
      effortDaysOff.push(item);
    });
  });
  (data.effort_routines || []).forEach(function (item) {
    effortTasks.push({
      id: item.id,
      name: item.name,
      project_id: EFFORT_ROUTINE_ID,
      is_routine: true,
      progress: 0,
      start: "",
      end: "",
      row_type: "routine"
    });
  });
}

function loadEffort(message) {
  ensureEffortMonth();
  if (message) {
    setEffortStatus(message);
  } else {
    setEffortStatus("読み込んでいます…", "busy");
  }
  return api("/api/effort").then(function (data) {
    applyEffortBoard(data);
    renderEffort();
    if (message) {
      setEffortStatus(message);
    } else {
      setEffortStatus("");
    }
  }).catch(function (error) {
    console.error(error);
    setEffortStatus("読み込めませんでした。サーバーが起動しているか確認してください。", "error");
  });
}

function refreshEffort(message, scroller) {
  var left = scroller ? scroller.scrollLeft : 0;
  var top = scroller ? scroller.scrollTop : 0;
  return loadEffort(message).then(function () {
    if (scroller) {
      var next = document.getElementById("effort-plan-scroll");
      next.scrollLeft = left;
      next.scrollTop = top;
    }
  });
}

function upsertEffort(body, message, scroller) {
  return api("/api/effort", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  }).then(function () {
    return refreshEffort(message || "保存しました。", scroller);
  }).catch(function (error) {
    console.error(error);
    setEffortStatus("保存に失敗しました: " + error.message, "error");
  });
}

function fillEffortProjectSelect() {
  var select = document.getElementById("effort-add-project");
  select.innerHTML = "";
  effortProjects.forEach(function (project) {
    var option = document.createElement("option");
    option.value = project.id;
    option.textContent = project.name;
    select.appendChild(option);
  });
}

function fillEffortPickTable(tbodyId, selectAllId, wrapSelector, tasks) {
  var tbody = document.getElementById(tbodyId);
  var selectAll = document.getElementById(selectAllId);
  var wrap = document.querySelector(wrapSelector);
  tbody.textContent = "";
  selectAll.checked = false;
  selectAll.indeterminate = false;
  if (wrap) {
    wrap.hidden = tasks.length === 0;
  }
  tasks.forEach(function (task) {
    var project = effortProjects.find(function (item) {
      return item.id === task.project_id;
    });
    var tr = document.createElement("tr");
    var checkTd = document.createElement("td");
    checkTd.className = "effort-pick-check";
    var box = document.createElement("input");
    box.type = "checkbox";
    box.name = "task_id";
    box.value = task.id;
    box.setAttribute("aria-label", task.name + " を選択");
    checkTd.appendChild(box);
    var projectTd = document.createElement("td");
    projectTd.textContent = task.is_routine ? "定型" : (project ? project.name : "");
    var taskTd = document.createElement("td");
    taskTd.textContent = task.name;
    var statusTd = document.createElement("td");
    if (task.is_routine) {
      statusTd.textContent = "定型";
    } else {
      var status = taskStatusLabel(task);
      var badge = document.createElement("span");
      badge.className = "tbl-status";
      badge.setAttribute("data-status", status);
      badge.textContent = status;
      statusTd.appendChild(badge);
      if (isOverdue(task)) {
        var overdue = document.createElement("span");
        overdue.className = "tbl-overdue";
        overdue.textContent = "遅延";
        statusTd.appendChild(overdue);
      }
    }
    tr.appendChild(checkTd);
    tr.appendChild(projectTd);
    tr.appendChild(taskTd);
    tr.appendChild(statusTd);
    tbody.appendChild(tr);
  });
  syncEffortPickTable(tbody, selectAll);
}

function syncEffortPickTable(tbody, selectAll) {
  var boxes = tbody.querySelectorAll('input[name="task_id"]');
  var checked = 0;
  boxes.forEach(function (box) {
    box.closest("tr").classList.toggle("is-selected", box.checked);
    if (box.checked) {
      checked += 1;
    }
  });
  if (!boxes.length) {
    selectAll.checked = false;
    selectAll.indeterminate = false;
    return;
  }
  selectAll.checked = checked === boxes.length;
  selectAll.indeterminate = checked > 0 && checked < boxes.length;
}

function bindEffortPickTable(tbodyId, selectAllId) {
  var tbody = document.getElementById(tbodyId);
  var selectAll = document.getElementById(selectAllId);
  tbody.addEventListener("change", function (event) {
    if (event.target.name === "task_id") {
      syncEffortPickTable(tbody, selectAll);
    }
  });
  selectAll.addEventListener("change", function () {
    tbody.querySelectorAll('input[name="task_id"]').forEach(function (box) {
      box.checked = selectAll.checked;
    });
    syncEffortPickTable(tbody, selectAll);
  });
}

function applyEffortAssignMode(mode) {
  var modal = document.getElementById("effort-assign-modal");
  modal.setAttribute("data-assign-mode", mode);
  modal.setAttribute(
    "aria-labelledby",
    mode === "create" ? "effort-assign-title effort-assign-create-heading" : "effort-assign-title"
  );
}

function focusEffortAssignMode(mode) {
  if (mode === "create") {
    document.getElementById("effort-add-name").focus();
    return;
  }
  var first = document.querySelector('#effort-assign-list input[name="task_id"]');
  if (first) {
    first.focus();
    return;
  }
  document.getElementById("effort-assign-to-create").focus();
}

function setEffortAssignMode(mode) {
  applyEffortAssignMode(mode);
  resetEffortCreateFields();
  focusEffortAssignMode(mode);
}

function openEffortAssign() {
  var available = effortUnassignedTasks();
  var empty = document.getElementById("effort-assign-empty");
  var submit = document.getElementById("effort-assign-submit");
  fillEffortPickTable(
    "effort-assign-list",
    "effort-assign-all",
    "#effort-assign-form .effort-pick-wrap",
    available
  );
  empty.hidden = available.length > 0;
  submit.disabled = available.length === 0;
  resetEffortCreateFields();
  var mode = available.length ? "pick" : "create";
  applyEffortAssignMode(mode);
  document.getElementById("effort-assign-modal").showModal();
  focusEffortAssignMode(mode);
}

function closeEffortAssign() {
  var modal = document.getElementById("effort-assign-modal");
  if (modal.open) {
    modal.close();
  }
}

function openEffortUnpin() {
  var available = effortPinnedTasks(effortYear, effortMonth);
  var empty = document.getElementById("effort-unpin-empty");
  var submit = document.getElementById("effort-unpin-submit");
  fillEffortPickTable(
    "effort-unpin-list",
    "effort-unpin-all",
    "#effort-unpin-form .effort-pick-wrap",
    available
  );
  empty.hidden = available.length > 0;
  submit.disabled = available.length === 0;
  document.getElementById("effort-unpin-modal").showModal();
}

function closeEffortUnpin() {
  var modal = document.getElementById("effort-unpin-modal");
  if (modal.open) {
    modal.close();
  }
}

function isoToSlashDate(iso) {
  return String(iso || "").slice(0, 10).replace(/-/g, "/");
}

function slashToIsoDate(value) {
  var text = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return text;
  }
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(text)) {
    return text.replace(/\//g, "-");
  }
  return "";
}

function effortPickerIso(picker, inputId) {
  if (picker && picker.selectedDates && picker.selectedDates.length) {
    return formatDate(picker.selectedDates[0]);
  }
  return slashToIsoDate(document.getElementById(inputId).value);
}

function bindEffortDatePickers() {
  if (typeof flatpickr !== "function") {
    return;
  }
  var modal = document.getElementById("effort-assign-modal");
  var base = {
    locale: "ja",
    dateFormat: "Y/m/d",
    allowInput: false,
    disableMobile: true,
    appendTo: modal,
    onReady: function (selectedDates, dateStr, instance) {
      instance.calendarContainer.style.zIndex = "30";
    }
  };
  effortAddStartPicker = flatpickr("#effort-add-start", Object.assign({}, base, {
    onChange: function (selectedDates) {
      if (!effortAddEndPicker) {
        return;
      }
      if (selectedDates.length) {
        effortAddEndPicker.set("minDate", selectedDates[0]);
        if (effortAddEndPicker.selectedDates.length && effortAddEndPicker.selectedDates[0] < selectedDates[0]) {
          effortAddEndPicker.clear();
        }
      } else {
        effortAddEndPicker.set("minDate", null);
      }
    }
  }));
  effortAddEndPicker = flatpickr("#effort-add-end", Object.assign({}, base, {
    onChange: function (selectedDates) {
      if (!effortAddStartPicker) {
        return;
      }
      if (selectedDates.length) {
        effortAddStartPicker.set("maxDate", selectedDates[0]);
        if (effortAddStartPicker.selectedDates.length && effortAddStartPicker.selectedDates[0] > selectedDates[0]) {
          effortAddStartPicker.clear();
        }
      } else {
        effortAddStartPicker.set("maxDate", null);
      }
    }
  }));
  document.getElementById("effort-add-start-toggle").addEventListener("click", function () {
    effortAddStartPicker.open();
  });
  document.getElementById("effort-add-end-toggle").addEventListener("click", function () {
    effortAddEndPicker.open();
  });
  document.getElementById("effort-add-start-clear").addEventListener("click", function () {
    effortAddStartPicker.clear();
    effortAddEndPicker.set("minDate", null);
  });
  document.getElementById("effort-add-end-clear").addEventListener("click", function () {
    effortAddEndPicker.clear();
    effortAddStartPicker.set("maxDate", null);
  });
}

function syncEffortCreateKind() {
  var form = document.getElementById("effort-add-form");
  var modal = document.getElementById("effort-assign-modal");
  var noProjects = effortProjects.length === 0;
  var selected = document.querySelector('#effort-add-form input[name="effort_add_kind"]:checked');
  var kind = noProjects ? "routine" : (selected ? selected.value : "project");
  if (noProjects) {
    var routineRadio = document.querySelector('#effort-add-form input[name="effort_add_kind"][value="routine"]');
    if (routineRadio) {
      routineRadio.checked = true;
    }
  }
  form.setAttribute("data-add-kind", kind);
  form.setAttribute("data-no-projects", noProjects ? "true" : "false");
  modal.setAttribute("data-add-kind", kind);
  modal.setAttribute("data-no-projects", noProjects ? "true" : "false");
  document.getElementById("effort-add-project").required = kind === "project";
  document.getElementById("effort-add-start").required = kind === "project";
  document.getElementById("effort-add-end").required = kind === "project";
  document.getElementById("effort-add-submit").disabled = kind === "project" && noProjects;
}

function resetEffortCreateFields() {
  var range = effortMonthRange(effortYear, effortMonth);
  fillEffortProjectSelect();
  document.getElementById("effort-add-name").value = "";
  var projectRadio = document.querySelector('#effort-add-form input[name="effort_add_kind"][value="project"]');
  if (projectRadio) {
    projectRadio.checked = effortProjects.length > 0;
  }
  var routineRadio = document.querySelector('#effort-add-form input[name="effort_add_kind"][value="routine"]');
  if (routineRadio && effortProjects.length === 0) {
    routineRadio.checked = true;
  }
  syncEffortCreateKind();
  if (effortAddStartPicker && effortAddEndPicker) {
    effortAddEndPicker.set("minDate", null);
    effortAddStartPicker.set("maxDate", null);
    effortAddStartPicker.setDate(isoToSlashDate(range.from), false);
    effortAddEndPicker.setDate(isoToSlashDate(range.to), false);
    effortAddEndPicker.set("minDate", isoToSlashDate(range.from));
    effortAddStartPicker.set("maxDate", isoToSlashDate(range.to));
    return;
  }
  document.getElementById("effort-add-start").value = isoToSlashDate(range.from);
  document.getElementById("effort-add-end").value = isoToSlashDate(range.to);
}

function closeEffortDialogs() {
  closeEffortAssign();
  closeEffortUnpin();
}

function updateEffortEmptyState() {
  document.getElementById("page-effort").setAttribute("data-effort-empty", "false");
}

function getEffortDayEvents(dateStr) {
  var field = effortCalendarKind();
  return effortRows.filter(function (row) {
    return row.date === dateStr && row[field];
  }).map(function (row) {
    var task = effortTasks.find(function (item) {
      return item.id === row.task_id;
    });
    return {
      title: (task ? task.name : row.task_id) + " " + formatHours(row[field]) + "時間",
      status: task && task.is_routine ? "定型" : (task ? taskStatusLabel(task) : "未着手"),
      overdue: field === "hours" && task && !task.is_routine ? isOverdue(task) : false,
      planned: field === "planned"
    };
  });
}

function appendEffortEvents(parent, dayEvents, className, moreClassName) {
  var shown = Math.min(dayEvents.length, 2);
  for (var i = 0; i < shown; i += 1) {
    var eventEl = document.createElement("div");
    eventEl.className = className;
    eventEl.setAttribute("data-status", dayEvents[i].status);
    if (dayEvents[i].planned) {
      eventEl.classList.add(className + "--planned");
    }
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

function setEffortPanel(panel, daysView, selectedBtn) {
  document.getElementById("page-effort").setAttribute("data-effort-panel", panel);
  document.querySelectorAll("#page-effort button.summary-item").forEach(function (btn) {
    btn.setAttribute("aria-pressed", btn === selectedBtn ? "true" : "false");
  });
  if (panel === "days" && daysView) {
    setEffortView(daysView);
  }
}

function setEffortView(view) {
  document.getElementById("page-effort").setAttribute("data-effort-view", view);
  document.getElementById("effort-board").setAttribute("data-effort-view", view);
  document.getElementById("effort-view-planned").setAttribute("aria-pressed", view === "planned" ? "true" : "false");
  document.getElementById("effort-view-actual").setAttribute("aria-pressed", view === "actual" ? "true" : "false");
  document.getElementById("effort-view-plan").setAttribute("aria-pressed", view === "plan" ? "true" : "false");
  if (view !== "plan") {
    renderEffortCalendarGrid(effortYear, effortMonth);
    renderEffortCalendarList(effortYear, effortMonth);
  }
}

function renderEffort() {
  ensureEffortMonth();
  updateEffortEmptyState();
  document.getElementById("effort-year").textContent = effortYear;
  document.getElementById("effort-month").textContent = effortMonth;
  var range = effortMonthRange(effortYear, effortMonth);
  var monthHours = 0;
  effortRows.forEach(function (row) {
    if (row.date < range.from || row.date > range.to) {
      return;
    }
    if (row.hours) {
      monthHours += row.hours;
    }
  });
  var capacity = effortWorkdayCount(effortYear, effortMonth) * 7;
  document.getElementById("effort-sum-hours").textContent = formatHours(monthHours) + " H";
  document.getElementById("effort-sum-assigned").textContent =
    effortAssignedProjectCount(effortYear, effortMonth) + " 件";
  document.getElementById("effort-sum-capacity").textContent = formatHours(capacity) + " H";
  document.getElementById("effort-capacity-note").textContent =
    monthHours > capacity ? "目安を超えています" : "";

  var groupsEl = document.getElementById("effort-task-groups");
  groupsEl.innerHTML = "";
  var visible = effortVisibleTasks(range);
  var listPlanTotal = 0;
  var listHourTotal = 0;
  if (!visible.length) {
    var empty = document.createElement("p");
    empty.className = "empty-note";
    empty.textContent = "この月に重なるタスクと記録はありません。";
    groupsEl.appendChild(empty);
  } else {
    var wrap = document.createElement("div");
    wrap.className = "effort-task-table-wrap";
    var table = document.createElement("table");
    table.className = "effort-task-table";
    var thead = document.createElement("thead");
    thead.innerHTML =
      "<tr>" +
      '<th class="col-project">案件</th><th>タスク</th><th class="col-status">状態</th>' +
      '<th class="num">計画</th><th class="num">実績</th><th class="num">差</th>' +
      "</tr>";
    table.appendChild(thead);
    var tbody = document.createElement("tbody");
    var anyPlan = false;
    effortTableGroups().forEach(function (project) {
      var rows = visible.filter(function (task) {
        return task.project_id === project.id;
      });
      if (!rows.length) {
        return;
      }
      var projectPlan = 0;
      var projectHours = 0;
      var projectHasPlan = false;
      rows.forEach(function (task, index) {
        var month = 0;
        var monthPlan = 0;
        var hasPlan = false;
        effortRows.forEach(function (row) {
          if (row.task_id !== task.id) {
            return;
          }
          if (row.date >= range.from && row.date <= range.to) {
            month += row.hours || 0;
            if (row.planned != null) {
              monthPlan += row.planned;
              hasPlan = true;
              anyPlan = true;
            }
          }
        });
        listPlanTotal += monthPlan;
        listHourTotal += month;
        projectPlan += monthPlan;
        projectHours += month;
        if (hasPlan) {
          projectHasPlan = true;
        }
        var tr = document.createElement("tr");
        if (index === 0) {
          var projectTd = document.createElement("td");
          projectTd.className = "col-project";
          projectTd.rowSpan = rows.length;
          projectTd.textContent = project.name;
          tr.appendChild(projectTd);
        }
        var taskTd = document.createElement("td");
        if (task.is_routine) {
          taskTd.textContent = task.name;
        } else {
          var link = document.createElement("a");
          link.href = projectPath(task.project_id);
          link.setAttribute("data-nav", "");
          link.textContent = task.name;
          taskTd.appendChild(link);
        }
        var statusTd = document.createElement("td");
        statusTd.className = "col-status";
        if (task.is_routine) {
          statusTd.textContent = "定型";
        } else {
          var status = taskStatusLabel(task);
          statusTd.innerHTML =
            '<span class="tbl-status" data-status="' + escapeHtml(status) + '">' + escapeHtml(status) + "</span>" +
            (isOverdue(task) ? '<span class="tbl-overdue">遅延</span>' : "");
        }
        var planTd = document.createElement("td");
        planTd.className = "num task-plan";
        planTd.textContent = hasPlan ? formatHours(monthPlan) : "未設定";
        var hourTd = document.createElement("td");
        hourTd.className = "num task-actual";
        hourTd.textContent = formatHours(month);
        var deltaTd = document.createElement("td");
        deltaTd.className = "num";
        deltaTd.textContent = formatDelta(month, monthPlan, hasPlan);
        tr.appendChild(taskTd);
        tr.appendChild(statusTd);
        tr.appendChild(planTd);
        tr.appendChild(hourTd);
        tr.appendChild(deltaTd);
        tbody.appendChild(tr);
      });
      tbody.appendChild(effortSubtotalRow(projectPlan, projectHours, projectHasPlan));
    });
    table.appendChild(tbody);
    var tfoot = document.createElement("tfoot");
    tfoot.innerHTML =
      "<tr>" +
      '<th colspan="3">合計</th>' +
      '<td class="num task-plan">' + (anyPlan ? formatHours(listPlanTotal) : "未設定") + "</td>" +
      '<td class="num task-actual">' + formatHours(listHourTotal) + "</td>" +
      '<td class="num">' + formatDelta(listHourTotal, listPlanTotal, anyPlan) + "</td>" +
      "</tr>" +
      "<tr>" +
      '<th colspan="3">目安</th>' +
      '<td class="num" colspan="3">' + formatHours(capacity) + " H</td>" +
      "</tr>";
    table.appendChild(tfoot);
    wrap.appendChild(table);
    groupsEl.appendChild(wrap);
  }

  renderEffortAssigned();
  renderEffortCalendarGrid(effortYear, effortMonth);
  renderEffortCalendarList(effortYear, effortMonth);
  renderEffortPlanTable(effortYear, effortMonth, effortPinnedTasks(effortYear, effortMonth), range);
}

function renderEffortAssigned() {
  var list = document.getElementById("effort-assigned-list");
  var empty = document.getElementById("effort-assigned-empty");
  var items = effortAssignedProjects(effortYear, effortMonth);
  list.innerHTML = "";
  if (!items.length) {
    empty.hidden = false;
    list.hidden = true;
    return;
  }
  empty.hidden = true;
  list.hidden = false;
  items.forEach(function (item) {
    var li = document.createElement("li");
    if (item.id === EFFORT_ROUTINE_ID) {
      li.innerHTML =
        '<div class="effort-assigned-card effort-assigned-card--static">' +
        '<div class="effort-assigned-head"><h3>' + escapeHtml(item.name) +
        "</h3></div>" +
        '<p class="effort-assigned-meta">割り当て ' + item.taskCount +
        " 件　今月の実績 " + formatHours(item.hours) + " H</p></div>";
    } else {
      li.innerHTML =
        '<a class="effort-assigned-card" href="' + projectPath(item.id) + '" data-nav>' +
        '<div class="effort-assigned-head"><h3>' + escapeHtml(item.name) +
        '</h3><span class="open-label">開く</span></div>' +
        '<p class="effort-assigned-meta">割り当て ' + item.taskCount +
        " 件　今月の実績 " + formatHours(item.hours) + " H</p></a>";
    }
    list.appendChild(li);
  });
}

function renderEffortPlanTable(year, month, visible, range) {
  var wrap = document.getElementById("effort-plan-scroll");
  wrap.innerHTML = "";
  if (!visible.length) {
    var empty = document.createElement("p");
    empty.className = "effort-plan-empty";
    empty.textContent = "割り当てた案件はありません。タスクを割り当てるか追加してください。";
    wrap.appendChild(empty);
    return;
  }

  var last = range.last;
  var table = document.createElement("table");
  table.className = "effort-plan-table";
  var thead = document.createElement("thead");
  var weekdayRow = document.createElement("tr");
  var dateRow = document.createElement("tr");
  var projectHead = document.createElement("th");
  projectHead.className = "effort-plan-project";
  projectHead.rowSpan = 2;
  projectHead.textContent = "案件";
  var taskHead = document.createElement("th");
  taskHead.className = "effort-plan-task";
  taskHead.rowSpan = 2;
  taskHead.textContent = "タスク";
  var kindHead = document.createElement("th");
  kindHead.className = "effort-plan-kind";
  kindHead.rowSpan = 2;
  kindHead.textContent = "";
  weekdayRow.appendChild(projectHead);
  weekdayRow.appendChild(taskHead);
  weekdayRow.appendChild(kindHead);
  for (var day = 1; day <= last; day += 1) {
    var dateStr = toDateStr(year, month, day);
    var weekdayTh = document.createElement("th");
    weekdayTh.className = "effort-plan-date effort-plan-weekday";
    weekdayTh.textContent = DAYS_JA[weekdayOf(dateStr)];
    applyPlanDateTone(weekdayTh, dateStr);
    var dateTh = document.createElement("th");
    dateTh.className = "effort-plan-date effort-plan-date-num";
    dateTh.textContent = String(day);
    applyPlanDateTone(dateTh, dateStr);
    if (dateStr === effortToday()) {
      dateTh.classList.add("effort-plan-date--today");
    }
    weekdayRow.appendChild(weekdayTh);
    dateRow.appendChild(dateTh);
  }
  var totalHead = document.createElement("th");
  totalHead.className = "effort-plan-total";
  totalHead.rowSpan = 2;
  totalHead.textContent = "合計";
  weekdayRow.appendChild(totalHead);
  thead.appendChild(weekdayRow);
  thead.appendChild(dateRow);
  table.appendChild(thead);

  var tbody = document.createElement("tbody");
  var dayPlan = [];
  var dayHour = [];
  var allPlan = 0;
  var allHour = 0;
  for (var initDay = 0; initDay < last; initDay += 1) {
    dayPlan[initDay] = 0;
    dayHour[initDay] = 0;
  }
  effortTableGroups().forEach(function (project) {
    var rows = visible.filter(function (task) {
      return task.project_id === project.id;
    });
    rows.forEach(function (task, index) {
      var planTotal = 0;
      var hourTotal = 0;
      var planRow = document.createElement("tr");
      planRow.className = "effort-plan-row--planned";
      var hourRow = document.createElement("tr");
      hourRow.className = "effort-plan-row--actual";
      if (index === 0) {
        var projectTh = document.createElement("th");
        projectTh.className = "effort-plan-project";
        projectTh.rowSpan = rows.length * 2;
        projectTh.textContent = project.name;
        planRow.appendChild(projectTh);
      }
      var nameTh = document.createElement("th");
      nameTh.className = "effort-plan-task";
      nameTh.rowSpan = 2;
      nameTh.textContent = task.name;
      var planKind = document.createElement("th");
      planKind.className = "effort-plan-kind";
      planKind.textContent = "計画";
      var hourKind = document.createElement("th");
      hourKind.className = "effort-plan-kind";
      hourKind.textContent = "実績";
      planRow.appendChild(nameTh);
      planRow.appendChild(planKind);
      hourRow.appendChild(hourKind);
      for (var dayNum = 1; dayNum <= last; dayNum += 1) {
        var cellDate = toDateStr(year, month, dayNum);
        var entry = findEffortEntry(cellDate, task.id);
        if (entry && entry.planned != null) {
          planTotal += entry.planned;
          dayPlan[dayNum - 1] += entry.planned;
          allPlan += entry.planned;
        }
        if (entry && entry.hours != null) {
          hourTotal += entry.hours;
          dayHour[dayNum - 1] += entry.hours;
          allHour += entry.hours;
        }
        planRow.appendChild(effortPlanInputCell(cellDate, task.id, "planned", entry && entry.planned));
        hourRow.appendChild(effortPlanInputCell(cellDate, task.id, "hours", entry && entry.hours));
      }
      var planSum = document.createElement("td");
      planSum.className = "effort-plan-total";
      planSum.textContent = planTotal ? formatHours(planTotal) : "—";
      var hourSum = document.createElement("td");
      hourSum.className = "effort-plan-total";
      hourSum.textContent = hourTotal ? formatHours(hourTotal) : "—";
      planRow.appendChild(planSum);
      hourRow.appendChild(hourSum);
      tbody.appendChild(planRow);
      tbody.appendChild(hourRow);
    });
  });
  table.appendChild(tbody);
  var tfoot = document.createElement("tfoot");
  var footPlan = document.createElement("tr");
  footPlan.className = "effort-plan-row--planned";
  var footHour = document.createElement("tr");
  footHour.className = "effort-plan-row--actual";
  var footProject = document.createElement("th");
  footProject.className = "effort-plan-project";
  footProject.rowSpan = 2;
  footProject.textContent = "合計";
  var footTask = document.createElement("th");
  footTask.className = "effort-plan-task";
  footTask.rowSpan = 2;
  footTask.textContent = "";
  var footPlanKind = document.createElement("th");
  footPlanKind.className = "effort-plan-kind";
  footPlanKind.textContent = "計画";
  var footHourKind = document.createElement("th");
  footHourKind.className = "effort-plan-kind";
  footHourKind.textContent = "実績";
  footPlan.appendChild(footProject);
  footPlan.appendChild(footTask);
  footPlan.appendChild(footPlanKind);
  footHour.appendChild(footHourKind);
  for (var footDay = 1; footDay <= last; footDay += 1) {
    var footDate = toDateStr(year, month, footDay);
    var planCell = document.createElement("td");
    planCell.textContent = dayPlan[footDay - 1] ? formatHours(dayPlan[footDay - 1]) : "—";
    var hourCell = document.createElement("td");
    hourCell.textContent = dayHour[footDay - 1] ? formatHours(dayHour[footDay - 1]) : "—";
    if (isEffortBlocked(footDate)) {
      planCell.classList.add("effort-plan-cell--blocked");
      hourCell.classList.add("effort-plan-cell--blocked");
    }
    footPlan.appendChild(planCell);
    footHour.appendChild(hourCell);
  }
  var footPlanTotal = document.createElement("td");
  footPlanTotal.className = "effort-plan-total";
  footPlanTotal.textContent = allPlan ? formatHours(allPlan) : "—";
  var footHourTotal = document.createElement("td");
  footHourTotal.className = "effort-plan-total";
  footHourTotal.textContent = allHour ? formatHours(allHour) : "—";
  footPlan.appendChild(footPlanTotal);
  footHour.appendChild(footHourTotal);
  tfoot.appendChild(footPlan);
  tfoot.appendChild(footHour);
  table.appendChild(tfoot);
  wrap.appendChild(table);
}

function effortPlanInputCell(dateStr, taskId, field, value) {
  var td = document.createElement("td");
  if (isEffortBlocked(dateStr)) {
    td.className = "effort-plan-cell--blocked";
    td.textContent = "—";
    return td;
  }
  var input = document.createElement("input");
  input.type = "number";
  input.min = "0";
  input.max = "24";
  input.step = "0.5";
  input.setAttribute("aria-label", (field === "planned" ? "計画 " : "実績 ") + dateStr);
  if (value != null) {
    input.value = String(value);
  }
  input.addEventListener("change", function () {
    var parsed = parseEffortHours(input.value);
    if (parsed === false) {
      setEffortStatus("時間は 0 から 24 の 0.5 刻みで入力してください。", "error");
      var entry = findEffortEntry(dateStr, taskId);
      input.value = entry && entry[field] != null ? String(entry[field]) : "";
      return;
    }
    var body = { date: dateStr, task_id: taskId };
    body[field] = parsed;
    upsertEffort(body, "保存しました。", document.getElementById("effort-plan-scroll"));
  });
  td.appendChild(input);
  return td;
}

function renderEffortCalendarGrid(year, month) {
  var grid = document.getElementById("effort-grid");
  grid.innerHTML = "";
  var firstDow = new Date(year, month - 1, 1).getDay();
  var daysIn = new Date(year, month, 0).getDate();
  var prevMonth = month === 1 ? 12 : month - 1;
  var prevYear = month === 1 ? year - 1 : year;
  var prevDays = new Date(prevYear, prevMonth, 0).getDate();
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
    var nationalHoliday = !isOther && isEffortNationalHoliday(dateStr);
    var customHoliday = !isOther && effortHasHolidayOff(dateStr);
    var hasLeave = !isOther && effortHasLeaveOff(dateStr);
    var isHoliday = nationalHoliday || customHoliday;
    var blocked = !isOther && isEffortBlocked(dateStr);

    if (isOther) {
      cell.classList.add("cal-cell--other-month");
    }
    if (hasLeave) {
      cell.classList.add("cal-cell--leave");
    }
    if (isHoliday) {
      cell.classList.add("cal-cell--holiday");
    }
    if (dow === 0 || isHoliday) {
      cell.classList.add("cal-cell--sun");
    } else if (dow === 6) {
      cell.classList.add("cal-cell--sat");
    }
    if (!isOther && dateStr === effortToday()) {
      cell.classList.add("cal-cell--today");
    }

    var num = document.createElement("span");
    num.className = "cal-date-num";
    num.textContent = day;
    cell.appendChild(num);

    if (nationalHoliday) {
      var holidayEl = document.createElement("span");
      holidayEl.className = "cal-holiday-name";
      holidayEl.textContent = holidayName(dateStr);
      cell.appendChild(holidayEl);
    } else if (customHoliday) {
      var customHolidayEl = document.createElement("span");
      customHolidayEl.className = "cal-holiday-name";
      customHolidayEl.textContent = effortFirstOffName(dateStr, "holiday");
      cell.appendChild(customHolidayEl);
    }
    if (hasLeave) {
      var leaveEl = document.createElement("span");
      leaveEl.className = "cal-leave-name";
      leaveEl.textContent = effortFirstOffName(dateStr, "leave");
      cell.appendChild(leaveEl);
    }

    if (!isOther) {
      var dayEvents = getEffortDayEvents(dateStr);
      if (dayEvents.length) {
        cell.classList.add("cal-cell--has-events");
        appendEffortEvents(cell, dayEvents, "cal-event", "cal-event-more");
      }
      if (blocked) {
        cell.classList.add("cal-cell--blocked");
      }
    }
    grid.appendChild(cell);
  }
}

function renderEffortCalendarList(year, month) {
  var list = document.getElementById("effort-list");
  list.innerHTML = "";
  var daysIn = new Date(year, month, 0).getDate();
  for (var day = 1; day <= daysIn; day += 1) {
    var dateStr = toDateStr(year, month, day);
    var dow = new Date(year, month - 1, day).getDay();
    var isHoliday = isEffortNationalHoliday(dateStr) || effortHasHolidayOff(dateStr);
    var hasLeave = effortHasLeaveOff(dateStr);
    var blocked = isEffortBlocked(dateStr);
    var dayEvents = getEffortDayEvents(dateStr);
    var row = document.createElement("div");
    row.className = "cal-list-row";
    if (dateStr === effortToday()) {
      row.classList.add("cal-list-row--today");
    }
    if (hasLeave) {
      row.classList.add("cal-list-row--leave");
    }
    if (isHoliday) {
      row.classList.add("cal-list-row--holiday");
    } else if (dow === 0) {
      row.classList.add("cal-list-row--sun");
    } else if (dow === 6) {
      row.classList.add("cal-list-row--sat");
    }
    if (blocked) {
      row.classList.add("cal-list-row--blocked");
    }

    var datePart = document.createElement("div");
    datePart.className = "cal-list-date";
    var dateNum = document.createElement("div");
    dateNum.className = "cal-list-date-num";
    dateNum.textContent = day;
    var dateDay = document.createElement("div");
    dateDay.className = "cal-list-date-day";
    dateDay.textContent = isHoliday ? "休" : DAYS_JA[dow];
    datePart.appendChild(dateNum);
    datePart.appendChild(dateDay);
    row.appendChild(datePart);

    var eventsPart = document.createElement("div");
    eventsPart.className = "cal-list-events";
    if (!dayEvents.length) {
      var empty = document.createElement("p");
      empty.className = "cal-list-no-events";
      empty.textContent = effortCalendarKind() === "planned" ? "計画なし" : "実績なし";
      eventsPart.appendChild(empty);
    } else {
      appendEffortEvents(eventsPart, dayEvents, "cal-list-event", "cal-list-event-more");
    }
    row.appendChild(eventsPart);
    list.appendChild(row);
  }
}

function bindEffortUi() {
  bindEffortDatePickers();
  document.getElementById("effort-prev").addEventListener("click", function () {
    effortMonth -= 1;
    if (effortMonth < 1) {
      effortMonth = 12;
      effortYear -= 1;
    }
    renderEffort();
  });
  document.getElementById("effort-next").addEventListener("click", function () {
    effortMonth += 1;
    if (effortMonth > 12) {
      effortMonth = 1;
      effortYear += 1;
    }
    renderEffort();
  });
  document.getElementById("effort-this-month").addEventListener("click", function () {
    var parts = effortToday().split("-");
    effortYear = Number(parts[0]);
    effortMonth = Number(parts[1]);
    renderEffort();
  });

  document.querySelectorAll("#page-effort button.summary-item").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setEffortPanel(btn.getAttribute("data-panel"), btn.getAttribute("data-days-view"), btn);
    });
  });
  document.getElementById("effort-view-planned").addEventListener("click", function () {
    setEffortView("planned");
  });
  document.getElementById("effort-view-actual").addEventListener("click", function () {
    setEffortView("actual");
  });
  document.getElementById("effort-view-plan").addEventListener("click", function () {
    setEffortView("plan");
  });

  bindEffortPickTable("effort-assign-list", "effort-assign-all");
  bindEffortPickTable("effort-unpin-list", "effort-unpin-all");
  document.getElementById("effort-assign-btn").addEventListener("click", openEffortAssign);
  document.getElementById("effort-unpin-btn").addEventListener("click", openEffortUnpin);
  document.getElementById("effort-assign-cancel").addEventListener("click", closeEffortAssign);
  document.getElementById("effort-assign-to-create").addEventListener("click", function () {
    setEffortAssignMode("create");
  });
  document.getElementById("effort-assign-back").addEventListener("click", function () {
    setEffortAssignMode("pick");
  });
  document.querySelectorAll('#effort-add-form input[name="effort_add_kind"]').forEach(function (radio) {
    radio.addEventListener("change", syncEffortCreateKind);
  });
  document.getElementById("effort-unpin-cancel").addEventListener("click", closeEffortUnpin);
  ["effort-assign-modal", "effort-unpin-modal"].forEach(function (id) {
    document.getElementById(id).addEventListener("click", function (event) {
      if (event.target.id === id) {
        event.target.close();
      }
    });
  });

  document.getElementById("effort-assign-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var checked = document.querySelectorAll('#effort-assign-list input[name="task_id"]:checked');
    if (!checked.length) {
      setEffortStatus("割り当てるタスクを選んでください。", "error");
      return;
    }
    var month = effortMonthKey(effortYear, effortMonth);
    var requests = Array.prototype.map.call(checked, function (box) {
      return api("/api/effort-pins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month: month, task_id: box.value })
      });
    });
    Promise.all(requests).then(function () {
      closeEffortAssign();
      return refreshEffort("割り当てました。");
    }).catch(function (error) {
      console.error(error);
      setEffortStatus("割り当てに失敗しました: " + error.message, "error");
    });
  });

  document.getElementById("effort-unpin-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var checked = document.querySelectorAll('#effort-unpin-list input[name="task_id"]:checked');
    if (!checked.length) {
      setEffortStatus("外すタスクを選んでください。", "error");
      return;
    }
    var month = effortMonthKey(effortYear, effortMonth);
    var requests = Array.prototype.map.call(checked, function (box) {
      return api("/api/effort-pins", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month: month, task_id: box.value })
      });
    });
    Promise.all(requests).then(function () {
      closeEffortUnpin();
      return refreshEffort("外しました。");
    }).catch(function (error) {
      console.error(error);
      setEffortStatus("外せませんでした: " + error.message, "error");
    });
  });

  document.getElementById("effort-add-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var kind = document.getElementById("effort-add-form").getAttribute("data-add-kind") || "project";
    var name = document.getElementById("effort-add-name").value.trim();
    if (!name) {
      setEffortStatus("タスク名を入力してください。", "error");
      return;
    }
    var created;
    if (kind === "routine") {
      created = api("/api/effort-routines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name })
      });
    } else {
      var projectId = document.getElementById("effort-add-project").value;
      var start = effortPickerIso(effortAddStartPicker, "effort-add-start");
      var end = effortPickerIso(effortAddEndPicker, "effort-add-end");
      if (!projectId || !start || !end) {
        setEffortStatus("プロジェクト、タスク名、期間を入力してください。", "error");
        return;
      }
      if (start > end) {
        setEffortStatus("終了日は開始日以降にしてください。", "error");
        return;
      }
      created = api("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project_id: projectId,
          name: name,
          start: start,
          end: end,
          progress: 0
        })
      });
    }
    created.then(function (task) {
      return api("/api/effort-pins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month: effortMonthKey(effortYear, effortMonth),
          task_id: task.id
        })
      });
    }).then(function () {
      closeEffortAssign();
      return refreshEffort(
        kind === "routine" ? "定型タスクを追加して割り当てました。" : "タスクを追加して割り当てました。"
      );
    }).catch(function (error) {
      console.error(error);
      setEffortStatus("追加に失敗しました: " + error.message, "error");
    });
  });
}

bindEffortUi();
