/* タスクの種別・状態・ガント用変換 */

function defaultTaskDates() {
  var reals = realTasks();
  if (reals.length) {
    var lastEnd = reals.reduce(function (latest, task) {
      return task.end > latest ? task.end : latest;
    }, reals[0].end);
    var start = addDays(lastEnd, 1);
    return { start: start, end: addDays(start, 2) };
  }
  var today = localToday();
  return { start: today, end: addDays(today, 2) };
}

function isOverdue(task) {
  if (!task || isSpacer(task) || Number(task.progress) >= 100) {
    return false;
  }
  return String(task.end) < localToday();
}

function taskStatusLabel(task) {
  var progress = Number(task && task.progress);
  if (!isFinite(progress) || progress <= 0) {
    return "未着手";
  }
  if (progress >= 100) {
    return "完了";
  }
  return "対応中";
}

function statusBadgeHtml(task) {
  var label = taskStatusLabel(task);
  return '<span class="tbl-status" data-status="' + escapeHtml(label) + '">' + escapeHtml(label) + "</span>";
}

function isSpacer(task) {
  return Boolean(task && task.row_type === "spacer");
}

function isOff(task) {
  return Boolean(task && (task.row_type === "leave" || task.row_type === "holiday"));
}

var TASK_COLORS = [
  { token: "", label: "青", swatch: "#2b7fe8" },
  { token: "teal", label: "青緑", swatch: "#14b8a6" },
  { token: "green", label: "緑", swatch: "#22c55e" },
  { token: "purple", label: "紫", swatch: "#8b5cf6" },
  { token: "slate", label: "灰", swatch: "#64748b" },
  { token: "pink", label: "桃", swatch: "#ec4899" }
];

function taskColorMeta(token) {
  var wanted = String(token || "");
  var found = TASK_COLORS.filter(function (item) {
    return item.token === wanted;
  })[0];
  return found || TASK_COLORS[0];
}

function taskColorClass(token) {
  var meta = taskColorMeta(token);
  return meta.token ? "bar-color-" + meta.token : "";
}

function offKindLabel(kind) {
  return kind === "holiday" ? "休日" : "休暇";
}

function workTasks() {
  return tasks.filter(function (task) {
    return !isSpacer(task) && !isOff(task);
  });
}

function realTasks() {
  return workTasks();
}

function toGanttTasks() {
  return tasks.map(function (task) {
    var item = {
      id: task.id,
      name: isSpacer(task) ? " " : task.name,
      start: task.start,
      end: task.end,
      progress: isSpacer(task) ? 0 : task.progress,
      dependencies: isSpacer(task) ? "" : task.dependencies
    };
    if (isSpacer(task)) {
      item.custom_class = "is-spacer";
    } else {
      var classes = [];
      if (isOverdue(task)) {
        classes.push("is-overdue");
      } else if (taskStatusLabel(task) === "完了") {
        classes.push("is-done");
      } else {
        var colorClass = taskColorClass(task.color);
        if (colorClass) {
          classes.push(colorClass);
        }
      }
      if (classes.length) {
        item.custom_class = classes.join(" ");
      }
    }
    return item;
  });
}
