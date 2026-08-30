/* 案件の一覧 */

var PROJECT_LIST_PAGE_SIZE = 10;
var PROJECT_LIST_STATUS_OPTS = ["進行中", "完了"];
var listProjects = [];
var listFilter = "";
var listPage = 1;
var listSort = { key: null, asc: true };

function isProjectsPage() {
  return parseRoute().page === "projects";
}

function setProjectsStatus(message, kind) {
  var el = document.getElementById("projects-status");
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
}

function projectListStatusLabel(project) {
  return projectIsClosed(project) ? "完了" : "進行中";
}

function assignDisplayIds(rows) {
  return rows.map(function (project, index) {
    return Object.assign({}, project, { seq: index + 1 });
  });
}

function mergePublicProject(updated) {
  function merge(list) {
    return list.map(function (item) {
      if (item.id !== updated.id) {
        return item;
      }
      return Object.assign({}, item, updated);
    });
  }
  listProjects = merge(listProjects);
  projects = merge(projects);
}

function sortValue(project, key) {
  if (key === "status") {
    return projectListStatusLabel(project);
  }
  if (key === "id") {
    return project.seq;
  }
  if (key === "name") {
    return project.name;
  }
  if (key === "start" || key === "end") {
    return project[key] || "";
  }
  return "";
}

function sortRows(rows, key, asc) {
  return rows.slice().sort(function (a, b) {
    var va = sortValue(a, key);
    var vb = sortValue(b, key);
    if (typeof va === "number" && typeof vb === "number") {
      return asc ? va - vb : vb - va;
    }
    var sa = String(va != null ? va : "");
    var sb = String(vb != null ? vb : "");
    return asc ? sa.localeCompare(sb, "ja") : sb.localeCompare(sa, "ja");
  });
}

function filteredListProjects() {
  var rows = listProjects.filter(function (project) {
    if (listFilter === "進行中") {
      return !projectIsClosed(project);
    }
    if (listFilter === "完了") {
      return projectIsClosed(project);
    }
    return true;
  });
  if (!listSort.key) {
    return rows;
  }
  return sortRows(rows, listSort.key, listSort.asc);
}

function totalPagesFor(rows) {
  return Math.ceil(rows.length / PROJECT_LIST_PAGE_SIZE);
}

function clampListPage(rows) {
  var totalPages = totalPagesFor(rows);
  if (totalPages === 0) {
    listPage = 1;
    return;
  }
  if (listPage > totalPages) {
    listPage = totalPages;
  }
  if (listPage < 1) {
    listPage = 1;
  }
}

function formatProjectDate(value) {
  var text = String(value || "").trim();
  return text || "未設定";
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function isValidDate(year, month, day) {
  if (year < 1900 || year > 2100) {
    return false;
  }
  var dt = new Date(year, month - 1, day);
  return dt.getFullYear() === year && dt.getMonth() === month - 1 && dt.getDate() === day;
}

function isoFromParts(year, month, day) {
  return year + "-" + pad2(month) + "-" + pad2(day);
}

function parseIsoDate(value) {
  var match = String(value || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return null;
  }
  var year = parseInt(match[1], 10);
  var month = parseInt(match[2], 10);
  var day = parseInt(match[3], 10);
  if (!isValidDate(year, month, day)) {
    return null;
  }
  return { year: year, month: month, day: day };
}

function renderDateCell(td, value) {
  var text = formatProjectDate(value);
  td.textContent = text;
  td.classList.toggle("tbl-unset", text === "未設定");
}

function renderNameCell(td, project) {
  td.textContent = project.name;
}

function renderStatusCell(td, project) {
  td.textContent = "";
  var span = document.createElement("span");
  span.className = "projects-state" + (projectIsClosed(project) ? " is-closed" : "");
  span.textContent = projectListStatusLabel(project);
  td.appendChild(span);
}

function updateSortHeaders() {
  document.querySelectorAll("#page-projects th.tbl-sortable").forEach(function (th) {
    var key = th.getAttribute("data-sort");
    var icon = th.querySelector(".tbl-sort-icon");
    var active = listSort.key === key;
    th.setAttribute("aria-sort", active ? (listSort.asc ? "ascending" : "descending") : "none");
    if (icon) {
      icon.textContent = active ? (listSort.asc ? "▲" : "▼") : "↕";
      icon.classList.toggle("is-active", active);
    }
  });
}

function fillListPager(rows) {
  var pager = document.getElementById("projects-pager");
  var countEl = document.getElementById("projects-count");
  if (!pager) {
    return;
  }
  var totalPages = totalPagesFor(rows);
  if (countEl) {
    countEl.textContent = rows.length + "件 / " + (totalPages || 0) + "ページ";
  }
  pager.textContent = "";
  if (totalPages === 0) {
    return;
  }
  var prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "pager-btn";
  prevBtn.textContent = "前へ";
  prevBtn.disabled = listPage === 1;
  prevBtn.addEventListener("click", function () {
    listPage -= 1;
    renderProjectListTable();
  });
  pager.appendChild(prevBtn);
  var i;
  for (i = 1; i <= totalPages; i += 1) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pager-btn" + (i === listPage ? " is-active" : "");
    btn.textContent = String(i);
    btn.dataset.page = String(i);
    if (i === listPage) {
      btn.setAttribute("aria-current", "page");
    }
    btn.addEventListener("click", function () {
      listPage = parseInt(this.dataset.page, 10);
      renderProjectListTable();
    });
    pager.appendChild(btn);
  }
  var nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "pager-btn";
  nextBtn.textContent = "次へ";
  nextBtn.disabled = listPage === totalPages;
  nextBtn.addEventListener("click", function () {
    listPage += 1;
    renderProjectListTable();
  });
  pager.appendChild(nextBtn);
}

function renderProjectListTable() {
  var tbody = document.getElementById("projects-tbody");
  var wrap = document.getElementById("projects-table-wrap");
  if (!tbody) {
    return;
  }
  tbody.textContent = "";
  if (wrap) {
    wrap.classList.remove("is-cal-open");
  }
  var rows = filteredListProjects();
  clampListPage(rows);
  fillListPager(rows);
  updateSortHeaders();
  if (!rows.length) {
    var emptyTr = document.createElement("tr");
    var emptyTd = document.createElement("td");
    emptyTd.colSpan = 6;
    emptyTd.className = "tbl-empty";
    emptyTd.textContent = "該当する案件はありません。";
    emptyTr.appendChild(emptyTd);
    tbody.appendChild(emptyTr);
    return;
  }
  var start = (listPage - 1) * PROJECT_LIST_PAGE_SIZE;
  var pageRows = rows.slice(start, start + PROJECT_LIST_PAGE_SIZE);
  pageRows.forEach(function (project) {
    var tr = document.createElement("tr");
    if (projectIsClosed(project)) {
      tr.className = "row-done";
    }
    var idTd = document.createElement("td");
    idTd.className = "tbl-cell-readonly tbl-id";
    idTd.textContent = String(project.seq);
    var nameTd = document.createElement("td");
    nameTd.className = "tbl-cell-editable";
    nameTd.setAttribute("title", "クリックして編集");
    nameTd.setAttribute("data-project-id", project.id);
    nameTd.setAttribute("data-col", "name");
    renderNameCell(nameTd, project);
    var startTd = document.createElement("td");
    startTd.className = "tbl-cell-editable tbl-date";
    startTd.setAttribute("title", "クリックして編集");
    startTd.setAttribute("data-project-id", project.id);
    startTd.setAttribute("data-col", "start");
    renderDateCell(startTd, project.start);
    var endTd = document.createElement("td");
    endTd.className = "tbl-cell-editable tbl-date";
    endTd.setAttribute("title", "クリックして編集");
    endTd.setAttribute("data-project-id", project.id);
    endTd.setAttribute("data-col", "end");
    renderDateCell(endTd, project.end);
    var statusTd = document.createElement("td");
    statusTd.className = "tbl-cell-editable";
    statusTd.setAttribute("title", "クリックして編集");
    statusTd.setAttribute("data-project-id", project.id);
    statusTd.setAttribute("data-col", "status");
    renderStatusCell(statusTd, project);
    var actionTd = document.createElement("td");
    actionTd.className = "tbl-cell-readonly";
    var actions = document.createElement("div");
    actions.className = "projects-row-actions";
    var open = document.createElement("a");
    open.href = projectPath(project.id);
    open.setAttribute("data-nav", "");
    open.textContent = "開く";
    actions.appendChild(open);
    actionTd.appendChild(actions);
    tr.appendChild(idTd);
    tr.appendChild(nameTd);
    tr.appendChild(startTd);
    tr.appendChild(endTd);
    tr.appendChild(statusTd);
    tr.appendChild(actionTd);
    tbody.appendChild(tr);
  });
}

function showProjectListLayout() {
  var loading = document.getElementById("projects-loading");
  var empty = document.getElementById("projects-empty");
  var content = document.getElementById("projects-content");
  if (loading) {
    loading.hidden = true;
  }
  if (!listProjects.length) {
    if (empty) {
      empty.hidden = false;
    }
    if (content) {
      content.hidden = true;
    }
    return;
  }
  if (empty) {
    empty.hidden = true;
  }
  if (content) {
    content.hidden = false;
  }
  var filterEl = document.getElementById("projects-filter");
  if (filterEl) {
    filterEl.value = listFilter;
  }
  renderProjectListTable();
}

function patchListProject(projectId, body) {
  return api("/api/projects/" + encodeURIComponent(projectId), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  }).then(function (updated) {
    mergePublicProject(updated);
    showProjectListLayout();
    return updated;
  });
}

function makeDateEditable(td, project, col) {
  if (td.classList.contains("is-editing")) {
    return;
  }
  td.classList.add("is-editing");
  td.classList.remove("tbl-unset");
  td.textContent = "";
  var wrap = document.getElementById("projects-table-wrap");
  if (wrap) {
    wrap.classList.add("is-cal-open");
  }
  var committed = false;
  var today = new Date();
  var parsed = parseIsoDate(project[col]);
  var viewYear = parsed ? parsed.year : today.getFullYear();
  var viewMonth = parsed ? parsed.month : today.getMonth() + 1;
  var selected = parsed ? isoFromParts(parsed.year, parsed.month, parsed.day) : "";

  var dpWrap = document.createElement("div");
  dpWrap.className = "dp-wrap";
  var cal = document.createElement("div");
  cal.className = "dp-calendar is-open";
  cal.setAttribute("role", "dialog");
  cal.setAttribute("aria-label", col === "start" ? "開始日" : "終了日");
  var header = document.createElement("div");
  header.className = "dp-cal-header";
  var prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "dp-nav-btn";
  prevBtn.setAttribute("aria-label", "前の月");
  prevBtn.innerHTML = "&#8249;";
  var title = document.createElement("span");
  title.className = "dp-cal-title";
  var nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "dp-nav-btn";
  nextBtn.setAttribute("aria-label", "次の月");
  nextBtn.innerHTML = "&#8250;";
  header.appendChild(prevBtn);
  header.appendChild(title);
  header.appendChild(nextBtn);
  var weekdays = document.createElement("div");
  weekdays.className = "dp-weekdays";
  ["日", "月", "火", "水", "木", "金", "土"].forEach(function (label, index) {
    var wd = document.createElement("span");
    wd.className = "dp-wd" + (index === 0 ? " dp-wd--sun" : index === 6 ? " dp-wd--sat" : "");
    wd.textContent = label;
    weekdays.appendChild(wd);
  });
  var grid = document.createElement("div");
  grid.className = "dp-cal-grid";
  cal.appendChild(header);
  cal.appendChild(weekdays);
  cal.appendChild(grid);
  dpWrap.appendChild(cal);
  td.appendChild(dpWrap);

  function renderGrid() {
    title.textContent = viewYear + "年" + viewMonth + "月";
    grid.textContent = "";
    var firstDay = new Date(viewYear, viewMonth - 1, 1).getDay();
    var lastDate = new Date(viewYear, viewMonth, 0).getDate();
    var prevLast = new Date(viewYear, viewMonth - 1, 0).getDate();
    var totalCells = Math.ceil((firstDay + lastDate) / 7) * 7;
    var i;
    for (i = 0; i < totalCells; i += 1) {
      var day;
      var year;
      var month;
      var isOther = false;
      if (i < firstDay) {
        month = viewMonth === 1 ? 12 : viewMonth - 1;
        year = viewMonth === 1 ? viewYear - 1 : viewYear;
        day = prevLast - firstDay + i + 1;
        isOther = true;
      } else if (i >= firstDay + lastDate) {
        month = viewMonth === 12 ? 1 : viewMonth + 1;
        year = viewMonth === 12 ? viewYear + 1 : viewYear;
        day = i - firstDay - lastDate + 1;
        isOther = true;
      } else {
        day = i - firstDay + 1;
        year = viewYear;
        month = viewMonth;
      }
      var iso = isoFromParts(year, month, day);
      var cell = document.createElement("span");
      var cls = ["dp-cell"];
      var dow = i % 7;
      if (isOther) {
        cls.push("dp-cell--other-month");
      } else {
        if (dow === 0) {
          cls.push("dp-cell--sun");
        }
        if (dow === 6) {
          cls.push("dp-cell--sat");
        }
        if (
          year === today.getFullYear() &&
          month === today.getMonth() + 1 &&
          day === today.getDate()
        ) {
          cls.push("dp-cell--today");
        }
        if (selected === iso) {
          cls.push("dp-cell--selected");
        }
      }
      cell.className = cls.join(" ");
      cell.textContent = String(day);
      if (isOther) {
        cell.setAttribute("data-other", "true");
      } else {
        cell.setAttribute("data-date", iso);
      }
      grid.appendChild(cell);
    }
  }

  function finish() {
    td.classList.remove("is-editing");
    if (wrap) {
      wrap.classList.remove("is-cal-open");
    }
    document.removeEventListener("click", onDocClick);
    document.removeEventListener("keydown", onKeyDown);
    renderDateCell(td, project[col]);
  }

  function confirmDate(iso) {
    if (committed) {
      return;
    }
    committed = true;
    document.removeEventListener("click", onDocClick);
    document.removeEventListener("keydown", onKeyDown);
    if (project[col] === iso) {
      finish();
      return;
    }
    var body = {};
    body[col] = iso;
    var label = col === "start" ? "開始日" : "終了日";
    var otherKey = col === "start" ? "end" : "start";
    var previousOther = project[otherKey] || "";
    patchListProject(project.id, body)
      .then(function (updated) {
        var message = iso ? label + "を更新しました。" : label + "を未設定にしました。";
        if (previousOther !== (updated[otherKey] || "")) {
          message += (otherKey === "end" ? "終了日" : "開始日") + "を未設定にしました。";
        }
        setProjectsStatus(message);
      })
      .catch(function (error) {
        console.error(error);
        finish();
        setProjectsStatus("保存に失敗しました: " + error.message, "error");
      });
  }

  function cancelEdit() {
    if (committed) {
      return;
    }
    committed = true;
    finish();
  }

  function onDocClick(event) {
    if (event.target.closest(".dp-wrap")) {
      return;
    }
    cancelEdit();
  }

  function onKeyDown(event) {
    if (event.key === "Escape") {
      cancelEdit();
    }
  }

  prevBtn.addEventListener("click", function (event) {
    event.preventDefault();
    viewMonth -= 1;
    if (viewMonth < 1) {
      viewMonth = 12;
      viewYear -= 1;
    }
    renderGrid();
  });
  nextBtn.addEventListener("click", function (event) {
    event.preventDefault();
    viewMonth += 1;
    if (viewMonth > 12) {
      viewMonth = 1;
      viewYear += 1;
    }
    renderGrid();
  });
  grid.addEventListener("click", function (event) {
    var cell = event.target.closest(".dp-cell");
    if (!cell || cell.getAttribute("data-other")) {
      return;
    }
    confirmDate(cell.getAttribute("data-date"));
  });
  renderGrid();
  window.setTimeout(function () {
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onKeyDown);
  }, 0);
}

function makeListEditable(td, project, col) {
  if (col === "start" || col === "end") {
    makeDateEditable(td, project, col);
    return;
  }
  if (td.classList.contains("is-editing")) {
    return;
  }
  td.classList.add("is-editing");
  td.textContent = "";
  var committed = false;
  var input;
  if (col === "status") {
    input = document.createElement("select");
    input.className = "tbl-select";
    PROJECT_LIST_STATUS_OPTS.forEach(function (opt) {
      var option = document.createElement("option");
      option.value = opt;
      option.textContent = opt;
      if (opt === projectListStatusLabel(project)) {
        option.selected = true;
      }
      input.appendChild(option);
    });
  } else {
    input = document.createElement("input");
    input.type = "text";
    input.className = "tbl-input";
    input.maxLength = 80;
    input.value = project.name;
  }
  td.appendChild(input);
  input.focus();
  if (input.tagName === "INPUT") {
    input.select();
  }

  function finish() {
    td.classList.remove("is-editing");
    if (col === "status") {
      renderStatusCell(td, project);
    } else {
      renderNameCell(td, project);
    }
  }

  function confirmEdit() {
    if (committed) {
      return;
    }
    committed = true;
    if (col === "status") {
      var nextClosed = input.value === "完了";
      if (projectIsClosed(project) === nextClosed) {
        finish();
        return;
      }
      patchListProject(project.id, { closed: nextClosed })
        .then(function () {
          setProjectsStatus(nextClosed ? "完了にしました。" : "進行中に戻しました。");
        })
        .catch(function (error) {
          console.error(error);
          finish();
          setProjectsStatus("保存に失敗しました: " + error.message, "error");
        });
      return;
    }
    var name = input.value.trim();
    if (!name) {
      finish();
      setProjectsStatus("名前を空にはできません。", "error");
      return;
    }
    if (name === project.name) {
      finish();
      return;
    }
    patchListProject(project.id, { name: name })
      .then(function () {
        setProjectsStatus("名前を更新しました。");
      })
      .catch(function (error) {
        console.error(error);
        finish();
        setProjectsStatus("保存に失敗しました: " + error.message, "error");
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
  if (col === "status") {
    input.addEventListener("change", confirmEdit);
  }
  input.addEventListener("blur", confirmEdit);
}

function loadProjectList(message) {
  var loading = document.getElementById("projects-loading");
  var empty = document.getElementById("projects-empty");
  var content = document.getElementById("projects-content");
  if (loading) {
    loading.hidden = false;
  }
  if (empty) {
    empty.hidden = true;
  }
  if (content) {
    content.hidden = true;
  }
  if (message) {
    setProjectsStatus(message);
  } else {
    setProjectsStatus("読み込んでいます…", "busy");
  }
  return api("/api/projects").then(function (data) {
    listProjects = assignDisplayIds(Array.isArray(data.projects) ? data.projects : []);
    projects = listProjects.map(function (project) {
      return Object.assign({}, project);
    });
    adoptCurrentProjectId();
    syncAppNav();
    showProjectListLayout();
    if (message) {
      setProjectsStatus(message);
    } else {
      setProjectsStatus("");
    }
  }).catch(function (error) {
    console.error(error);
    if (loading) {
      loading.hidden = true;
    }
    setProjectsStatus("読み込めませんでした。", "error");
  });
}

(function bindProjectListPage() {
  var page = document.getElementById("page-projects");
  var addBtn = document.getElementById("projects-add-btn");
  var filterEl = document.getElementById("projects-filter");
  var listBtn = document.getElementById("project-list-btn");
  if (!page) {
    return;
  }
  if (addBtn) {
    addBtn.addEventListener("click", function () {
      openProjectModal("add");
    });
  }
  if (listBtn) {
    listBtn.addEventListener("click", function () {
      closeProjectMenu();
      navigate("/projects");
    });
  }
  if (filterEl) {
    filterEl.addEventListener("change", function () {
      listFilter = filterEl.value;
      listPage = 1;
      renderProjectListTable();
    });
  }
  page.addEventListener("click", function (event) {
    var sortThEl = event.target.closest("th[data-sort]");
    if (sortThEl) {
      var key = sortThEl.getAttribute("data-sort");
      if (listSort.key === key) {
        listSort.asc = !listSort.asc;
      } else {
        listSort.key = key;
        listSort.asc = true;
      }
      listPage = 1;
      renderProjectListTable();
      return;
    }
    var td = event.target.closest("td.tbl-cell-editable");
    if (!td || td.classList.contains("is-editing")) {
      return;
    }
    if (page.querySelector(".is-editing")) {
      return;
    }
    var project = listProjects.find(function (item) {
      return item.id === td.getAttribute("data-project-id");
    });
    if (project) {
      makeListEditable(td, project, td.getAttribute("data-col"));
    }
  });
})();
