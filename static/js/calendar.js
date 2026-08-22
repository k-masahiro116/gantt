/* カレンダー */

function toDateStr(year, month, day) {
  return year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

function getDaysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function isCalendarToday(year, month, day) {
  var today = new Date();
  return today.getFullYear() === year && today.getMonth() + 1 === month && today.getDate() === day;
}

function getEventsForDate(dateStr) {
  return workTasks().filter(function (task) {
    return String(task.start) <= dateStr && dateStr <= String(task.end);
  }).map(function (task) {
    return {
      id: task.id,
      title: task.name,
      start: task.start,
      end: task.end,
      progress: task.progress,
      status: taskStatusLabel(task),
      overdue: isOverdue(task)
    };
  });
}

function loadHolidays() {
  if (holidaysPromise) {
    return holidaysPromise;
  }
  holidays = FALLBACK_HOLIDAYS;
  holidaysPromise = fetch("https://holidays-jp.github.io/api/v1/date.json")
    .then(function (response) {
      return response.ok ? response.json() : null;
    })
    .catch(function () {
      return null;
    })
    .then(function (data) {
      if (data) {
        holidays = data;
      }
      if (currentWorkspaceView() === "calendar") {
        renderCalendar(calYear, calMonth);
      }
      return holidays;
    });
  return holidaysPromise;
}

function ensureCalendarMonth() {
  if (calYear !== null && calMonth !== null) {
    return;
  }
  var today = new Date();
  calYear = today.getFullYear();
  calMonth = today.getMonth() + 1;
}

function renderCalendarView() {
  ensureCalendarMonth();
  renderCalendar(calYear, calMonth);
  loadHolidays();
  window.setTimeout(function () {
    scrollCalendarToToday();
  }, 100);
}

function renderCalendar(year, month) {
  if (!year || !month) {
    return;
  }
  calYearEl.textContent = year;
  calMonthEl.textContent = month;
  renderCalendarGrid(year, month);
  renderCalendarList(year, month);
}

function appendCalendarEvents(parent, dayEvents, className, moreClassName) {
  var shown = Math.min(dayEvents.length, 2);
  for (var i = 0; i < shown; i += 1) {
    var eventEl = document.createElement("div");
    eventEl.className = className;
    eventEl.setAttribute("data-status", dayEvents[i].status);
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

function renderCalendarGrid(year, month) {
  calGrid.innerHTML = "";
  var firstDow = new Date(year, month - 1, 1).getDay();
  var daysIn = getDaysInMonth(year, month);
  var prevMonth = month === 1 ? 12 : month - 1;
  var prevYear = month === 1 ? year - 1 : year;
  var prevDays = getDaysInMonth(prevYear, prevMonth);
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
    var nationalHoliday = !isOther && Boolean(holidays[dateStr]);
    var customHoliday = !isOther && dateHasHolidayOff(dateStr);
    var hasLeave = !isOther && dateHasLeaveOff(dateStr);
    var isHoliday = nationalHoliday || customHoliday;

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
    if (!isOther && isCalendarToday(year, month, day)) {
      cell.classList.add("cal-cell--today");
    }

    var numEl = document.createElement("span");
    numEl.className = "cal-date-num";
    numEl.textContent = day;
    cell.appendChild(numEl);

    if (nationalHoliday) {
      var holidayEl = document.createElement("span");
      holidayEl.className = "cal-holiday-name";
      holidayEl.textContent = holidays[dateStr];
      cell.appendChild(holidayEl);
    } else if (customHoliday) {
      var customHolidayEl = document.createElement("span");
      customHolidayEl.className = "cal-holiday-name";
      customHolidayEl.textContent = firstOffName(dateStr, "holiday");
      cell.appendChild(customHolidayEl);
    }
    if (hasLeave) {
      var leaveEl = document.createElement("span");
      leaveEl.className = "cal-leave-name";
      leaveEl.textContent = firstOffName(dateStr, "leave");
      cell.appendChild(leaveEl);
    }

    if (!isOther) {
      var dayEvents = getEventsForDate(dateStr);
      cell.classList.add("cal-cell--active");
      if (dayEvents.length) {
        cell.classList.add("cal-cell--has-events");
        appendCalendarEvents(cell, dayEvents, "cal-event", "cal-event-more");
      }
      (function (boundDate, boundEvents) {
        cell.addEventListener("click", function () {
          showCalendarDialog(boundDate, boundEvents);
        });
      })(dateStr, dayEvents);
    }
    calGrid.appendChild(cell);
  }
}

function renderCalendarList(year, month) {
  calList.innerHTML = "";
  var daysIn = getDaysInMonth(year, month);

  for (var day = 1; day <= daysIn; day += 1) {
    var dateStr = toDateStr(year, month, day);
    var dow = new Date(year, month - 1, day).getDay();
    var nationalHoliday = Boolean(holidays[dateStr]);
    var customHoliday = dateHasHolidayOff(dateStr);
    var hasLeave = dateHasLeaveOff(dateStr);
    var isHoliday = nationalHoliday || customHoliday;
    var dayEvents = getEventsForDate(dateStr);
    var dayOffs = daysOffCovering(dateStr);
    var row = document.createElement("div");
    row.className = "cal-list-row";
    row.id = "cal-row-" + dateStr;

    if (isCalendarToday(year, month, day)) {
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
    if (dayEvents.length || dayOffs.length) {
      row.classList.add("cal-list-row--has-events");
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
    if (!dayEvents.length && !dayOffs.length) {
      var empty = document.createElement("p");
      empty.className = "cal-list-no-events";
      empty.textContent = "予定なし";
      eventsPart.appendChild(empty);
    } else {
      dayOffs.forEach(function (item) {
        var offEl = document.createElement("div");
        offEl.className = "cal-list-off";
        offEl.setAttribute("data-kind", item.kind);
        offEl.textContent = item.name;
        eventsPart.appendChild(offEl);
      });
      if (dayEvents.length) {
        appendCalendarEvents(eventsPart, dayEvents, "cal-list-event", "cal-list-event-more");
      }
    }
    row.appendChild(eventsPart);
    (function (boundDate, boundEvents) {
      row.addEventListener("click", function () {
        showCalendarDialog(boundDate, boundEvents);
      });
    })(dateStr, dayEvents);
    calList.appendChild(row);
  }
}

function showCalendarDialog(dateStr, dayEvents) {
  calDialogDate = dateStr;
  var parts = dateStr.split("-");
  var month = parseInt(parts[1], 10);
  var day = parseInt(parts[2], 10);
  var dow = new Date(parseInt(parts[0], 10), month - 1, day).getDay();
  calDialogTitle.textContent = month + "月" + day + "日（" + DAYS_JA[dow] + "）";
  calDialogEvents.innerHTML = "";
  if (calDialogOffs) {
    calDialogOffs.innerHTML = "";
  }
  var dayOffs = daysOffCovering(dateStr);
  if (calDialogHoliday) {
    if (holidays[dateStr]) {
      calDialogHoliday.hidden = false;
      calDialogHoliday.textContent = "国民の祝日: " + holidays[dateStr];
    } else {
      calDialogHoliday.hidden = true;
      calDialogHoliday.textContent = "";
    }
  }
  if (calDialogEmpty) {
    calDialogEmpty.hidden = dayEvents.length > 0 || dayOffs.length > 0;
  }
  dayOffs.forEach(function (item) {
    if (!calDialogOffs) {
      return;
    }
    var row = document.createElement("li");
    row.className = "cal-dialog-off";
    var title = document.createElement("div");
    title.className = "cal-dialog-event-title";
    title.textContent = item.name;
    var statusBadge = document.createElement("span");
    statusBadge.className = "tbl-status";
    statusBadge.setAttribute("data-status", offKindLabel(item.kind));
    statusBadge.textContent = offKindLabel(item.kind);
    title.appendChild(statusBadge);
    var meta = document.createElement("div");
    meta.className = "cal-dialog-event-meta";
    meta.textContent = item.start + " 〜 " + item.end;
    var actions = document.createElement("div");
    actions.className = "cal-dialog-off-actions";
    var editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.textContent = "編集";
    editBtn.addEventListener("click", function (clickEvent) {
      clickEvent.stopPropagation();
      startEditOff(item);
    });
    var deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.textContent = "削除";
    deleteBtn.addEventListener("click", function (clickEvent) {
      clickEvent.stopPropagation();
      if (!window.confirm("「" + item.name + "」を削除しますか？")) {
        return;
      }
      deleteDayOff(item);
    });
    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    row.appendChild(title);
    row.appendChild(meta);
    row.appendChild(actions);
    calDialogOffs.appendChild(row);
  });
  dayEvents.forEach(function (eventItem) {
    var item = document.createElement("li");
    item.className = "cal-dialog-event";
    var title = document.createElement("div");
    title.className = "cal-dialog-event-title";
    title.textContent = eventItem.title;
    var statusBadge = document.createElement("span");
    statusBadge.className = "tbl-status";
    statusBadge.setAttribute("data-status", eventItem.status);
    statusBadge.textContent = eventItem.status;
    title.appendChild(statusBadge);
    if (eventItem.overdue) {
      var badge = document.createElement("span");
      badge.className = "overdue-badge";
      badge.textContent = "遅延";
      title.appendChild(badge);
    }
    var meta = document.createElement("div");
    meta.className = "cal-dialog-event-meta";
    var metaText = eventItem.start + " 〜 " + eventItem.end;
    metaText += "　進捗 " + eventItem.progress + "%";
    meta.textContent = metaText;
    var hint = document.createElement("div");
    hint.className = "cal-dialog-event-hint";
    hint.textContent = "クリックして詳細";
    item.appendChild(title);
    item.appendChild(meta);
    item.appendChild(hint);
    item.addEventListener("click", function (clickEvent) {
      var task = tasks.find(function (current) {
        return current.id === eventItem.id;
      });
      closeCalendarDialog();
      if (task) {
        showTaskPopup(task, clickEvent);
      }
      clickEvent.stopPropagation();
    });
    calDialogEvents.appendChild(item);
  });
  calOverlay.classList.add("is-open");
  calOverlay.setAttribute("aria-hidden", "false");
}

function closeCalendarDialog() {
  calOverlay.classList.remove("is-open");
  calOverlay.setAttribute("aria-hidden", "true");
  calDialogDate = null;
}

function scrollCalendarToToday() {
  if (window.matchMedia("(min-width: 768px)").matches) {
    return;
  }
  var today = localToday();
  var target = document.getElementById("cal-row-" + today);
  if (target) {
    target.scrollIntoView({ block: "start" });
  }
}

function goCalendarToday() {
  var today = new Date();
  calYear = today.getFullYear();
  calMonth = today.getMonth() + 1;
  renderCalendar(calYear, calMonth);
  window.setTimeout(function () {
    scrollCalendarToToday();
  }, 100);
  setStatus("今月を表示しています。");
}
