/* 休暇・休日（タスクではない） */

function setFormMode(kind) {
  var rowType = kind === "leave" || kind === "holiday" ? kind : "task";
  if (taskRowType) {
    taskRowType.value = rowType;
  }
  var offMode = rowType !== "task";
  if (taskWorkFields) {
    taskWorkFields.hidden = offMode;
  }
  var progressInput = document.getElementById("task-progress");
  if (progressInput) {
    progressInput.required = !offMode;
  }
}

function startAddOff(kind, dateStr) {
  if (!requireProject()) {
    return;
  }
  closeCalendarDialog();
  hideTaskPopup();
  resetForm();
  editingOffId = null;
  setFormMode(kind);
  var label = offKindLabel(kind);
  document.getElementById("task-name").value = label;
  document.getElementById("task-start").value = dateStr;
  document.getElementById("task-end").value = dateStr;
  formHeading.textContent = label + "を追加";
  saveButton.textContent = "追加";
  openTaskModal();
}

function startEditOff(item) {
  if (!item) {
    return;
  }
  closeCalendarDialog();
  hideTaskPopup();
  resetForm();
  editingOffId = item.id;
  setFormMode(item.kind);
  document.getElementById("task-id").value = item.id;
  document.getElementById("task-name").value = item.name;
  document.getElementById("task-start").value = item.start;
  document.getElementById("task-end").value = item.end;
  formHeading.textContent = offKindLabel(item.kind) + "を編集";
  saveButton.textContent = "更新";
  openTaskModal();
}

function deleteDayOff(item) {
  if (!item) {
    return Promise.resolve();
  }
  var label = offKindLabel(item.kind);
  return api("/api/days-off/" + encodeURIComponent(item.id), { method: "DELETE" })
    .then(function () {
      closeCalendarDialog();
      closeTaskModal();
      return loadTasks(label + "を削除しました。");
    })
    .catch(function (error) {
      console.error(error);
      setStatus("削除に失敗しました: " + error.message, "error");
    });
}

function eachIsoDate(startStr, endStr) {
  var dates = [];
  var current = String(startStr || "");
  var last = String(endStr || current);
  if (!current) {
    return dates;
  }
  if (last < current) {
    last = current;
  }
  while (current <= last) {
    dates.push(current);
    current = addDays(current, 1);
  }
  return dates;
}

function buildGanttHolidays() {
  var leaveDates = [];
  var holidayDates = [];
  daysOff.forEach(function (item) {
    var target = item.kind === "holiday" ? holidayDates : leaveDates;
    eachIsoDate(item.start, item.end).forEach(function (dateStr) {
      target.push({ date: dateStr, name: item.name || offKindLabel(item.kind) });
    });
  });
  var holidaysMap = {
    "var(--g-weekend-highlight-color)": "weekend"
  };
  if (leaveDates.length) {
    holidaysMap["#e0e7ff"] = leaveDates;
  }
  if (holidayDates.length) {
    holidaysMap["#fce7f3"] = holidayDates;
  }
  return holidaysMap;
}

function daysOffCovering(dateStr) {
  return daysOff.filter(function (item) {
    return String(item.start) <= dateStr && dateStr <= String(item.end);
  });
}

function dateHasHolidayOff(dateStr) {
  return daysOffCovering(dateStr).some(function (item) {
    return item.kind === "holiday";
  });
}

function dateHasLeaveOff(dateStr) {
  return daysOffCovering(dateStr).some(function (item) {
    return item.kind === "leave";
  });
}

function firstOffName(dateStr, kind) {
  var found = daysOffCovering(dateStr).find(function (item) {
    return item.kind === kind;
  });
  return found ? found.name : offKindLabel(kind);
}
