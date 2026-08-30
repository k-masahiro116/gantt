/* プロジェクト切替・追加・改名 */

function currentProject() {
  return projects.find(function (project) {
    return project.id === currentProjectId;
  }) || null;
}

function requireProject() {
  if (!currentProjectId) {
    setStatus("先にプロジェクトを追加してください。");
    return false;
  }
  return true;
}

function persistProjectId() {
  if (currentProjectId) {
    window.localStorage.setItem(PROJECT_STORAGE_KEY, currentProjectId);
  } else {
    window.localStorage.removeItem(PROJECT_STORAGE_KEY);
  }
}

function projectIsClosed(project) {
  return Boolean(project && project.closed);
}

function firstOpenProjectId() {
  var open = projects.find(function (project) {
    return !projectIsClosed(project);
  });
  if (open) {
    return open.id;
  }
  return projects.length ? projects[0].id : "";
}

function renderProjectSelect() {
  var previous = currentProjectId;
  projectSelect.innerHTML = "";
  if (!projects.length) {
    var empty = document.createElement("option");
    empty.value = "";
    empty.textContent = "プロジェクトがありません";
    projectSelect.appendChild(empty);
    projectSelect.disabled = true;
    renameProjectBtn.disabled = true;
    if (duplicateProjectBtn) {
      duplicateProjectBtn.disabled = true;
    }
    if (exportCsvBtn) {
      exportCsvBtn.disabled = true;
    }
    deleteProjectBtn.disabled = true;
    projectMenuBtn.disabled = true;
    openAddModalBtn.disabled = true;
    currentProjectId = "";
    persistProjectId();
    updateGanttHeading();
    syncAppNav();
    return;
  }
  projects.forEach(function (project) {
    var option = document.createElement("option");
    option.value = project.id;
    option.textContent = projectIsClosed(project) ? project.name + "（完了）" : project.name;
    projectSelect.appendChild(option);
  });
  if (!projects.some(function (project) { return project.id === previous; })) {
    currentProjectId = firstOpenProjectId();
  }
  projectSelect.value = currentProjectId;
  projectSelect.disabled = false;
  renameProjectBtn.disabled = false;
  if (duplicateProjectBtn) {
    duplicateProjectBtn.disabled = false;
  }
  if (exportCsvBtn) {
    exportCsvBtn.disabled = false;
  }
  deleteProjectBtn.disabled = false;
  projectMenuBtn.disabled = false;
  openAddModalBtn.disabled = false;
  persistProjectId();
  updateGanttHeading();
  syncAppNav();
}

function openProjectModal(mode, project) {
  projectForm.reset();
  if (mode === "rename" && project) {
    projectEditId.value = project.id;
    projectNameInput.value = project.name;
    projectFormHeading.textContent = "プロジェクト名を変更";
    projectSaveBtn.textContent = "更新";
  } else {
    projectEditId.value = "";
    projectNameInput.value = "";
    projectFormHeading.textContent = "プロジェクトを追加";
    projectSaveBtn.textContent = "追加";
  }
  if (!projectModal.open) {
    projectModal.showModal();
  }
  window.setTimeout(function () {
    projectNameInput.focus();
  }, 0);
}

function closeProjectModal() {
  if (projectModal.open) {
    projectModal.close();
  }
}

function closeProjectMenu() {
  projectMenuPanel.hidden = true;
  projectMenuBtn.setAttribute("aria-expanded", "false");
}
