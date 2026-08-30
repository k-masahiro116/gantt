/* ガントチャート描画 */

function resetGanttPointerState() {
  ganttPointerDownAt = 0;
  ganttPointerMoved = false;
}

function wasLongPressOrDrag() {
  return ganttPointerMoved;
}

function bindGanttPressGuard(container) {
  if (!container || container.dataset.pressGuardBound === "true") {
    return;
  }
  container.dataset.pressGuardBound = "true";
  container.addEventListener(
    "pointerdown",
    function (event) {
      ganttPointerDownAt = Date.now();
      ganttPointerX = event.clientX;
      ganttPointerY = event.clientY;
      ganttPointerMoved = false;
    },
    true
  );
  container.addEventListener(
    "pointermove",
    function (event) {
      if (!ganttPointerDownAt) {
        return;
      }
      if (
        Math.abs(event.clientX - ganttPointerX) > DRAG_MOVE_PX ||
        Math.abs(event.clientY - ganttPointerY) > DRAG_MOVE_PX
      ) {
        ganttPointerMoved = true;
      }
    },
    true
  );
  container.addEventListener("pointercancel", resetGanttPointerState, true);
}

function insertRowLabel(index) {
  if (index <= 0) {
    return "上に追加";
  }
  if (index >= tasks.length) {
    return "下に追加";
  }
  return "この間に追加";
}

function closeGutterInsertMenu() {
  if (!gutterInsertMenu) {
    return;
  }
  gutterInsertMenu.hidden = true;
  delete gutterInsertMenu.dataset.insertIndex;
  if (gutterInsertTrigger) {
    gutterInsertTrigger.setAttribute("aria-expanded", "false");
    gutterInsertTrigger = null;
  }
  highlightInsertRow(0, false);
}

function openGutterInsertMenu(btn) {
  if (!gutterInsertMenu) {
    return;
  }
  if (typeof closeProjectMenu === "function") {
    closeProjectMenu();
  }
  closeGutterInsertMenu();
  gutterInsertTrigger = btn;
  gutterInsertMenu.dataset.insertIndex = btn.dataset.insertIndex;
  btn.setAttribute("aria-expanded", "true");
  gutterInsertMenu.hidden = false;
  var rect = btn.getBoundingClientRect();
  gutterInsertMenu.style.left = rect.right + 4 + "px";
  gutterInsertMenu.style.top = rect.top + "px";
  var menuRect = gutterInsertMenu.getBoundingClientRect();
  if (menuRect.bottom > window.innerHeight - 8) {
    gutterInsertMenu.style.top = Math.max(8, rect.bottom - menuRect.height) + "px";
  }
  highlightInsertRow(Number(btn.dataset.insertIndex), true);
}

function toggleGutterInsertMenu(btn) {
  if (gutterInsertTrigger === btn && gutterInsertMenu && !gutterInsertMenu.hidden) {
    closeGutterInsertMenu();
    highlightInsertRow(0, false);
    return;
  }
  openGutterInsertMenu(btn);
}

function bindGutterInsertMenu() {
  if (!gutterInsertMenu || gutterInsertMenu.dataset.bound === "true") {
    return;
  }
  gutterInsertMenu.dataset.bound = "true";
  gutterInsertMenu.addEventListener("click", function (event) {
    var kindBtn = event.target.closest("[data-insert-kind]");
    if (!kindBtn) {
      return;
    }
    var index = Number(gutterInsertMenu.dataset.insertIndex);
    var kind = kindBtn.dataset.insertKind;
    closeGutterInsertMenu();
    if (kind === "spacer") {
      insertSpacer(index);
    } else if (kind === "task") {
      startAddAtIndex(index);
    }
  });
}

function highlightInsertRow(index, active) {
  var board = document.getElementById("gantt-board");
  if (!board) {
    return;
  }
  var guide = board.querySelector(".gantt-insert-guide");
  if (!active) {
    if (guide) {
      guide.hidden = true;
    }
    return;
  }
  if (!guide) {
    guide = document.createElement("div");
    guide.className = "gantt-insert-guide";
    guide.hidden = true;
    board.appendChild(guide);
  }
  guide.style.top = GANTT_HEADER_HEIGHT + index * GANTT_ROW_HEIGHT + "px";
  guide.hidden = false;
}

function renderGutter() {
  closeGutterInsertMenu();
  bindGutterInsertMenu();
  highlightInsertRow(0, false);
  ganttGutter.innerHTML = "";
  var height = GANTT_HEADER_HEIGHT + Math.max(tasks.length, 1) * GANTT_ROW_HEIGHT;
  if (ganttInstance && ganttInstance.$container && ganttInstance.$container.style.height) {
    height = parseInt(ganttInstance.$container.style.height, 10) || height;
  }
  ganttGutter.style.minHeight = height + "px";

  for (var index = 0; index <= tasks.length; index += 1) {
    var insertBtn = document.createElement("button");
    insertBtn.type = "button";
    insertBtn.className = "insert-row-btn";
    insertBtn.dataset.insertIndex = String(index);
    insertBtn.title = insertRowLabel(index);
    insertBtn.setAttribute("aria-label", insertRowLabel(index));
    insertBtn.setAttribute("aria-haspopup", "menu");
    insertBtn.setAttribute("aria-expanded", "false");
    insertBtn.setAttribute("aria-controls", "gutter-insert-menu");
    insertBtn.textContent = "+";
    insertBtn.style.top = GANTT_HEADER_HEIGHT + index * GANTT_ROW_HEIGHT - 10 + "px";
    insertBtn.addEventListener("mouseenter", function () {
      highlightInsertRow(Number(this.dataset.insertIndex), true);
    });
    insertBtn.addEventListener("mouseleave", function () {
      if (gutterInsertTrigger !== this) {
        highlightInsertRow(Number(this.dataset.insertIndex), false);
      }
    });
    ganttGutter.appendChild(insertBtn);
  }

  tasks.forEach(function (task, index) {
    if (!isSpacer(task)) {
      return;
    }
    var removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "remove-spacer-btn";
    removeBtn.dataset.removeId = task.id;
    removeBtn.title = "空行を削除";
    removeBtn.setAttribute("aria-label", "空行を削除");
    removeBtn.textContent = "×";
    removeBtn.style.top = GANTT_HEADER_HEIGHT + index * GANTT_ROW_HEIGHT + GANTT_ROW_HEIGHT / 2 - 10 + "px";
    ganttGutter.appendChild(removeBtn);
  });
}

function insertSpacer(index) {
  if (!requireProject()) {
    return Promise.resolve();
  }
  var anchor = realTasks()[0] || tasks[0];
  var day = anchor ? anchor.start : formatDate(new Date());
  return api("/api/tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project_id: currentProjectId,
      row_type: "spacer",
      name: "",
      start: day,
      end: day,
      progress: 0,
      dependencies: "",
      index: index
    })
  })
    .then(function (created) {
      return loadTasks("空行を追加しました。", { focusId: created && created.id });
    })
    .catch(function (error) {
      console.error(error);
      setStatus("空行の追加に失敗しました: " + error.message, "error");
    });
}

function spacerIndexFromPoint(container, clientY) {
  var rect = container.getBoundingClientRect();
  var y = clientY - rect.top;
  if (y < GANTT_HEADER_HEIGHT) {
    return -1;
  }
  return Math.floor((y - GANTT_HEADER_HEIGHT) / GANTT_ROW_HEIGHT);
}

function renderSpacerHits() {
  var container = ganttInstance && ganttInstance.$container;
  if (!container) {
    return;
  }
  Array.prototype.slice.call(container.querySelectorAll(".spacer-hit")).forEach(function (hit) {
    hit.remove();
  });
  tasks.forEach(function (task, index) {
    if (!isSpacer(task)) {
      return;
    }
    var hit = document.createElement("button");
    hit.type = "button";
    hit.className = "spacer-hit";
    hit.dataset.spacerId = task.id;
    hit.dataset.rowIndex = String(index);
    hit.title = "クリックしてタスクを追加";
    hit.setAttribute("aria-label", "空行にタスクを追加");
    hit.style.top = GANTT_HEADER_HEIGHT + index * GANTT_ROW_HEIGHT + "px";
    hit.style.height = GANTT_ROW_HEIGHT + "px";
    hit.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (wasLongPressOrDrag()) {
        resetGanttPointerState();
        return;
      }
      startAddFromSpacer(task);
    });
    container.appendChild(hit);
  });
  if (container.dataset.spacerClickBound === "true") {
    return;
  }
  container.dataset.spacerClickBound = "true";
  container.addEventListener("click", function (event) {
    if (event.target.closest(".spacer-hit")) {
      return;
    }
    var index = spacerIndexFromPoint(container, event.clientY);
    if (index < 0 || index >= tasks.length) {
      return;
    }
    var task = tasks[index];
    if (!isSpacer(task)) {
      return;
    }
    if (wasLongPressOrDrag()) {
      resetGanttPointerState();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    startAddFromSpacer(task);
  });
}

function ignoreVerticalWheelOnGantt(container) {
  if (!container) {
    return;
  }
  container.addEventListener(
    "wheel",
    function (event) {
      if (event.shiftKey) {
        return;
      }
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      var deltaY = event.deltaY;
      if (event.deltaMode === 1) {
        deltaY *= 16;
      } else if (event.deltaMode === 2) {
        deltaY *= window.innerHeight;
      }
      window.scrollBy(0, deltaY);
    },
    { passive: false }
  );
}

function weekLowerText(weekStart) {
  var weekEnd = new Date(weekStart.getTime());
  weekEnd.setDate(weekEnd.getDate() + 6);
  return weekStart.getDate() + " - " + weekEnd.getDate();
}

function initGanttViewModeOverrides() {
  Gantt.VIEW_MODE.WEEK.lower_text = weekLowerText;
  Gantt.VIEW_MODE.MONTH.padding = ["2y", "2y"];
  Gantt.VIEW_MODE.MONTH.column_width = 140;
}

function applyMonthDisplayRange(gantt) {
  if (!gantt || !gantt.options) {
    return;
  }
  gantt.options.infinite_padding = false;
}

function renderEmptyGantt(message) {
  ganttInstance = null;
  chartElement.innerHTML = '<p class="gantt-empty">' + escapeHtml(message) + "</p>";
  renderGutter();
  scrollTodayBtn.disabled = true;
  renderGanttColorLegend();
}

function getGanttScrollEl() {
  var container = (ganttInstance && ganttInstance.$container) || chartElement.querySelector(".gantt-container");
  var board = document.querySelector(".gantt-scroll");
  var candidates = [container, board];
  var index;
  for (index = 0; index < candidates.length; index += 1) {
    var el = candidates[index];
    if (el && el.scrollWidth > el.clientWidth + 2) {
      return el;
    }
  }
  return container || board;
}

function captureScrollLeft() {
  var el = getGanttScrollEl();
  if (!el) {
    return null;
  }
  var max = Math.max(el.scrollWidth - el.clientWidth, 1);
  return {
    left: el.scrollLeft,
    ratio: el.scrollLeft / max
  };
}

function scrollRowIntoView(taskId) {
  var hit = chartElement.querySelector('[data-spacer-id="' + taskId + '"]');
  var bar = chartElement.querySelector('.bar-wrapper[data-id="' + taskId + '"]');
  var el = hit || bar;
  if (el) {
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

function applyScrollLeft(saved, focusId) {
  window.requestAnimationFrame(function () {
    window.requestAnimationFrame(function () {
      if (focusId) {
        scrollRowIntoView(focusId);
        return;
      }
      var el = getGanttScrollEl();
      if (!el || !saved) {
        return;
      }
      var max = Math.max(el.scrollWidth - el.clientWidth, 0);
      if (saved.ratio != null && max > 0) {
        el.scrollLeft = saved.ratio * max;
      } else {
        el.scrollLeft = saved.left || 0;
      }
    });
  });
}

function scrollGanttToToday() {
  var container = getGanttScrollEl();
  var highlight = chartElement.querySelector(".current-highlight");
  if (!container || !highlight) {
    setStatus("今日の列が見つかりません。", "error");
    return;
  }
  var containerRect = container.getBoundingClientRect();
  var highlightRect = highlight.getBoundingClientRect();
  container.scrollLeft += highlightRect.left - containerRect.left - container.clientWidth / 2 + highlightRect.width / 2;
  setStatus("今日の位置を表示しています。");
}

function decorateBars() {
  Array.prototype.slice.call(chartElement.querySelectorAll(".bar-wrapper:not(.is-spacer)")).forEach(function (el) {
    el.setAttribute("title", "ドラッグで日程、クリックで詳細");
  });
}

function freezeGanttAnimations() {
  Array.prototype.slice.call(chartElement.querySelectorAll("animate")).forEach(function (el) {
    var target = el.parentNode;
    var name = el.getAttribute("attributeName");
    var to = el.getAttribute("to");
    if (target && name && to != null) {
      target.setAttribute(name, to);
    }
    el.remove();
  });
}

function renderGantt(options) {
  options = options || {};
  var savedScroll = captureScrollLeft();
  chartElement.innerHTML = "";
  if (!currentProjectId) {
    renderEmptyGantt("プロジェクトを追加すると、タスクを登録できます。");
    return;
  }
  if (!tasks.length) {
    renderEmptyGantt("このプロジェクトにはまだタスクがありません。「タスクを追加」か、左の + で空行を追加してください。");
    return;
  }
  var mount = document.createElement("div");
  mount.id = "gantt-chart-mount";
  chartElement.appendChild(mount);

  initGanttViewModeOverrides();
  ganttInstance = new Gantt(mount, toGanttTasks(), {
    view_mode: currentViewMode,
    scroll_to: "start",
    language: "ja",
    bar_height: GANTT_BAR_HEIGHT,
    padding: GANTT_PADDING,
    upper_header_height: 45,
    lower_header_height: 30,
    container_height: "auto",
    infinite_padding: false,
    readonly_dates: false,
    readonly_progress: false,
    holidays: buildGanttHolidays(),
    popup: function (ctx) {
      var found = tasks.find(function (item) {
        return item.id === ctx.task.id;
      });
      if (!found || isSpacer(found)) {
        return false;
      }
      var html = popupDetailHtml(found);
      ctx.set_title(html.title);
      ctx.set_subtitle(html.subtitle);
      ctx.set_details(html.details);
      ctx.add_action("Edit", function (task, chart, event) {
        if (event) {
          event.preventDefault();
          event.stopPropagation();
        }
        hideGanttPopup();
        startEdit(found);
      });
    },
    on_date_change: function (task, start, end) {
      ganttPointerMoved = true;
      var current = tasks.find(function (item) {
        return item.id === task.id;
      });
      if (!current || isSpacer(current)) {
        return;
      }
      patchTask(task.id, {
        start: formatDate(start),
        end: formatDate(end)
      }, "日程を保存しました。");
    },
    on_progress_change: function (task, progress) {
      ganttPointerMoved = true;
      var current = tasks.find(function (item) {
        return item.id === task.id;
      });
      if (!current || isSpacer(current)) {
        return;
      }
      patchTask(task.id, {
        progress: Math.round(progress)
      }, "進捗を保存しました。");
    },
    on_click: function (task) {
      if (wasLongPressOrDrag()) {
        resetGanttPointerState();
        return;
      }
      resetGanttPointerState();
      var found = tasks.find(function (item) {
        return item.id === task.id;
      });
      if (!found) {
        return;
      }
      if (isSpacer(found)) {
        hideGanttPopup();
        startAddFromSpacer(found);
        return;
      }
    }
  });

  applyMonthDisplayRange(ganttInstance);
  var container = ganttInstance.$container || chartElement.querySelector(".gantt-container");
  ignoreVerticalWheelOnGantt(container);
  bindGanttPressGuard(container);
  renderGutter();
  renderSpacerHits();
  decorateBars();
  freezeGanttAnimations();
  scrollTodayBtn.disabled = false;
  applyScrollLeft(savedScroll, options.focusId);
  renderGanttColorLegend();
}

function renderGanttColorLegend() {
  var legend = document.getElementById("gantt-color-legend");
  if (!legend) {
    return;
  }
  legend.innerHTML = "色 " + TASK_COLORS.map(function (item) {
    return '<span class="gantt-color-legend-item"><span class="task-color-dot" style="background:' +
      item.swatch + '"></span>' + escapeHtml(item.label) + "</span>";
  }).join("");
  legend.hidden = false;
}

