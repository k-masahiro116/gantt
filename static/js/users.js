/* ユーザー管理 */

var assignCache = { projects: [], users: [], assignments: [] };
var assignYear = null;
var assignMonth = null;

function isUsersPage() {
  return parseRoute().page === "users";
}

function currentUsersView() {
  return parseRoute().view || "list";
}

function formatMonthHours(hours) {
  var n = Number(hours);
  if (!isFinite(n) || n < 0) {
    n = 0;
  }
  return String(n) + " H";
}

function setUsersStatus(message, kind) {
  var el = document.getElementById("users-status");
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

function closeUsersModal() {
  var modal = document.getElementById("users-modal");
  if (modal && modal.open) {
    modal.close();
  }
}

function syncUsersView() {
  var page = document.getElementById("page-users");
  if (!page) {
    return;
  }
  var view = currentUsersView();
  page.dataset.usersView = view;
  var listBtn = document.getElementById("users-view-list");
  var assignBtn = document.getElementById("users-view-assignments");
  if (listBtn) {
    listBtn.setAttribute("aria-pressed", String(view === "list"));
  }
  if (assignBtn) {
    assignBtn.setAttribute("aria-pressed", String(view === "assignments"));
  }
  var listPanel = document.getElementById("users-list-panel");
  var assignPanel = document.getElementById("users-assign-panel");
  var addBtn = document.getElementById("users-add-btn");
  if (listPanel) {
    listPanel.hidden = view !== "list";
  }
  if (assignPanel) {
    assignPanel.hidden = view !== "assignments";
  }
  if (addBtn) {
    addBtn.hidden = view !== "list";
  }
  var monthNav = document.getElementById("users-assign-month");
  var thisMonthBtn = document.getElementById("users-assign-this-month");
  if (monthNav) {
    monthNav.hidden = view !== "assignments";
  }
  if (thisMonthBtn) {
    thisMonthBtn.hidden = view !== "assignments";
  }
}

function openUsersModal(mode, user) {
  var modal = document.getElementById("users-modal");
  var title = document.getElementById("users-modal-title");
  var save = document.getElementById("users-save-btn");
  var formMode = document.getElementById("users-form-mode");
  var editId = document.getElementById("users-edit-id");
  var loginField = document.getElementById("users-login");
  var nameField = document.getElementById("users-name");
  var loginLabel = document.getElementById("users-login-label");
  var nameLabel = document.getElementById("users-name-label");
  var activeLabel = document.getElementById("users-active-label");
  var activeField = document.getElementById("users-active");
  formMode.value = mode;
  editId.value = user && user.id ? user.id : "";
  loginField.value = user && user.login ? user.login : "";
  nameField.value = user && user.name ? user.name : "";
  loginLabel.hidden = false;
  loginField.readOnly = mode !== "add";
  loginField.required = mode === "add";
  nameLabel.hidden = false;
  nameField.required = true;
  activeLabel.hidden = mode === "add";
  if (activeField) {
    activeField.value = user && user.active === false ? "false" : "true";
  }
  if (mode === "add") {
    title.textContent = "ユーザーを追加";
    save.textContent = "追加する";
  } else {
    title.textContent = "編集";
    save.textContent = "保存する";
  }
  if (modal && !modal.open) {
    modal.showModal();
  }
  if (mode === "add") {
    loginField.focus();
  } else {
    nameField.focus();
  }
}

function renderUsersTable(users) {
  var body = document.getElementById("users-table-body");
  var wrap = document.getElementById("users-table-wrap");
  var loading = document.getElementById("users-loading");
  body.innerHTML = "";
  users.forEach(function (user) {
    var tr = document.createElement("tr");
    var nameTd = document.createElement("td");
    nameTd.textContent = user.name;
    var loginTd = document.createElement("td");
    loginTd.textContent = user.login;
    var stateTd = document.createElement("td");
    var state = document.createElement("span");
    state.className = "users-state" + (user.active ? "" : " is-stopped");
    state.textContent = user.active ? "利用中" : "停止";
    stateTd.appendChild(state);
    var hoursTd = document.createElement("td");
    hoursTd.textContent = formatMonthHours(user.month_hours);
    var actionsTd = document.createElement("td");
    var actions = document.createElement("div");
    actions.className = "users-row-actions";
    var edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "編集";
    edit.setAttribute("aria-label", user.name + " を編集");
    edit.addEventListener("click", function (event) {
      event.stopPropagation();
      openUsersModal("edit", user);
    });
    actions.appendChild(edit);
    actionsTd.appendChild(actions);
    tr.className = "users-row";
    tr.tabIndex = 0;
    tr.setAttribute("aria-label", user.name + " の工数を開く");
    tr.addEventListener("click", function (event) {
      if (event.target.closest("button")) {
        return;
      }
      navigate("/effort/" + encodeURIComponent(user.id));
    });
    tr.addEventListener("keydown", function (event) {
      if (event.target !== tr) {
        return;
      }
      if (event.key !== "Enter" && event.key !== " ") {
        return;
      }
      event.preventDefault();
      navigate("/effort/" + encodeURIComponent(user.id));
    });
    tr.appendChild(nameTd);
    tr.appendChild(loginTd);
    tr.appendChild(stateTd);
    tr.appendChild(hoursTd);
    tr.appendChild(actionsTd);
    body.appendChild(tr);
  });
  loading.hidden = true;
  wrap.hidden = false;
}

function resetAssignMonthToToday() {
  var parts = localToday().split("-").map(Number);
  assignYear = parts[0];
  assignMonth = parts[1];
}

function ensureAssignMonth() {
  if (!assignYear || !assignMonth) {
    resetAssignMonthToToday();
  }
}

function assignMonthKey() {
  ensureAssignMonth();
  return assignYear + "-" + String(assignMonth).padStart(2, "0");
}

function shiftAssignMonth(delta) {
  ensureAssignMonth();
  assignMonth += delta;
  if (assignMonth < 1) {
    assignMonth = 12;
    assignYear -= 1;
  } else if (assignMonth > 12) {
    assignMonth = 1;
    assignYear += 1;
  }
}

function paintAssignMonth() {
  ensureAssignMonth();
  var yearEl = document.getElementById("users-assign-year");
  var monthEl = document.getElementById("users-assign-month-num");
  if (yearEl) {
    yearEl.textContent = assignYear;
  }
  if (monthEl) {
    monthEl.textContent = assignMonth;
  }
}

function assignmentKey(projectId, userId, month) {
  return projectId + "\0" + userId + "\0" + month;
}

function renderAssignTable(projects, users, assignments) {
  var table = document.getElementById("users-assign-table");
  var wrap = document.getElementById("users-assign-wrap");
  var loading = document.getElementById("users-assign-loading");
  var empty = document.getElementById("users-assign-empty");
  if (!table || !wrap || !loading || !empty) {
    return;
  }
  paintAssignMonth();
  var month = assignMonthKey();
  var openProjects = projects.filter(function (project) {
    return !project.closed;
  });
  var activeUsers = users.filter(function (user) {
    return user.active;
  });
  var assigned = {};
  (assignments || []).forEach(function (row) {
    if (row.month !== month) {
      return;
    }
    assigned[assignmentKey(row.project_id, row.user_id, month)] = true;
  });
  loading.hidden = true;
  if (!openProjects.length) {
    empty.hidden = false;
    wrap.hidden = true;
    table.tHead.innerHTML = "";
    table.tBodies[0].innerHTML = "";
    return;
  }
  empty.hidden = true;
  var headRow = document.createElement("tr");
  var projectHead = document.createElement("th");
  projectHead.className = "col-project";
  projectHead.scope = "col";
  projectHead.textContent = "案件";
  headRow.appendChild(projectHead);
  activeUsers.forEach(function (user) {
    var th = document.createElement("th");
    th.className = "col-user";
    th.scope = "col";
    th.textContent = user.name;
    headRow.appendChild(th);
  });
  table.tHead.innerHTML = "";
  table.tHead.appendChild(headRow);
  var body = table.tBodies[0];
  body.innerHTML = "";
  openProjects.forEach(function (project) {
    var tr = document.createElement("tr");
    var nameTd = document.createElement("th");
    nameTd.className = "col-project";
    nameTd.scope = "row";
    nameTd.textContent = project.name;
    tr.appendChild(nameTd);
    activeUsers.forEach(function (user) {
      var td = document.createElement("td");
      td.className = "col-user";
      var checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = Boolean(assigned[assignmentKey(project.id, user.id, month)]);
      checkbox.setAttribute("aria-label", user.name + "を" + project.name + "に割り当て");
      checkbox.addEventListener("change", function () {
        saveProjectAssignment(project.id, user.id, checkbox);
      });
      td.appendChild(checkbox);
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
  wrap.hidden = false;
}

function saveProjectAssignment(projectId, userId, checkbox) {
  var assigned = checkbox.checked;
  var month = assignMonthKey();
  setUsersStatus(assigned ? "保存しています…" : "外しています…", "busy");
  api("/api/project-assignments", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project_id: projectId,
      user_id: userId,
      month: month,
      assigned: assigned
    })
  }).then(function () {
    assignCache.assignments = (assignCache.assignments || []).filter(function (row) {
      return !(row.project_id === projectId && row.user_id === userId && row.month === month);
    });
    if (assigned) {
      assignCache.assignments.push({
        project_id: projectId,
        user_id: userId,
        month: month
      });
    }
    var done = assigned ? "割り当てました。" : "外しました。";
    setUsersStatus(done);
    window.setTimeout(function () {
      if (document.getElementById("users-status").textContent === done) {
        setUsersStatus("");
      }
    }, 4000);
  }).catch(function (error) {
    checkbox.checked = !assigned;
    setUsersStatus(error.message, "error");
  });
}

function loadUsers(message) {
  var loading = document.getElementById("users-loading");
  var wrap = document.getElementById("users-table-wrap");
  var assignLoading = document.getElementById("users-assign-loading");
  var assignWrap = document.getElementById("users-assign-wrap");
  var assignEmpty = document.getElementById("users-assign-empty");
  syncUsersView();
  if (message) {
    setUsersStatus(message);
  } else {
    setUsersStatus("読み込んでいます…", "busy");
    if (loading) {
      loading.hidden = false;
    }
    if (wrap) {
      wrap.hidden = true;
    }
    if (assignLoading) {
      assignLoading.hidden = false;
    }
    if (assignWrap) {
      assignWrap.hidden = true;
    }
    if (assignEmpty) {
      assignEmpty.hidden = true;
    }
  }
  return Promise.all([
    api("/api/users"),
    api("/api/projects"),
    api("/api/project-assignments")
  ]).then(function (results) {
    var users = Array.isArray(results[0].users) ? results[0].users : [];
    var projects = Array.isArray(results[1].projects) ? results[1].projects : [];
    var assignments = Array.isArray(results[2].assignments) ? results[2].assignments : [];
    assignCache = { projects: projects, users: users, assignments: assignments };
    renderUsersTable(users);
    renderAssignTable(projects, users, assignments);
    if (message) {
      setUsersStatus(message);
      window.setTimeout(function () {
        if (document.getElementById("users-status").textContent === message) {
          setUsersStatus("");
        }
      }, 4000);
    } else {
      setUsersStatus("");
    }
  }).catch(function (error) {
    console.error(error);
    setUsersStatus("読み込めませんでした。", "error");
  });
}

(function bindUsersPage() {
  var addBtn = document.getElementById("users-add-btn");
  var form = document.getElementById("users-form");
  var modal = document.getElementById("users-modal");
  var listBtn = document.getElementById("users-view-list");
  var assignBtn = document.getElementById("users-view-assignments");
  if (!addBtn || !form || !modal) {
    return;
  }
  if (listBtn) {
    listBtn.addEventListener("click", function () {
      navigate("/users");
    });
  }
  if (assignBtn) {
    assignBtn.addEventListener("click", function () {
      navigate("/users/assignments");
    });
  }
  var prevBtn = document.getElementById("users-assign-prev");
  var nextBtn = document.getElementById("users-assign-next");
  var thisMonthBtn = document.getElementById("users-assign-this-month");
  if (prevBtn) {
    prevBtn.addEventListener("click", function () {
      shiftAssignMonth(-1);
      renderAssignTable(assignCache.projects, assignCache.users, assignCache.assignments);
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener("click", function () {
      shiftAssignMonth(1);
      renderAssignTable(assignCache.projects, assignCache.users, assignCache.assignments);
    });
  }
  if (thisMonthBtn) {
    thisMonthBtn.addEventListener("click", function () {
      resetAssignMonthToToday();
      renderAssignTable(assignCache.projects, assignCache.users, assignCache.assignments);
    });
  }
  addBtn.addEventListener("click", function () {
    openUsersModal("add");
  });
  document.getElementById("users-cancel-btn").addEventListener("click", closeUsersModal);
  document.getElementById("users-modal-close").addEventListener("click", closeUsersModal);
  modal.addEventListener("click", function (event) {
    if (event.target === modal) {
      closeUsersModal();
    }
  });
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var mode = document.getElementById("users-form-mode").value;
    var userId = document.getElementById("users-edit-id").value;
    var request;
    if (mode === "add") {
      request = api("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          login: document.getElementById("users-login").value,
          name: document.getElementById("users-name").value
        })
      });
    } else {
      request = api("/api/users/" + encodeURIComponent(userId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: document.getElementById("users-name").value,
          active: document.getElementById("users-active").value === "true"
        })
      });
    }
    request
      .then(function () {
        closeUsersModal();
        var done = mode === "add" ? "追加しました。" : "保存しました。";
        return loadUsers(done);
      })
      .catch(function (error) {
        setUsersStatus(error.message, "error");
      });
  });
})();
