/* ガント／カレンダー／タスク／工数の画面切替 */

function applyWorkspaceView() {
  var view = currentWorkspaceView();
  if (view !== "calendar" && view !== "tasks" && view !== "effort") {
    view = "gantt";
  }
  pageGantt.setAttribute("data-workspace-view", view);
  workspaceViewButtons.forEach(function (button) {
    button.setAttribute("aria-pressed", String(button.dataset.workspaceView === view));
  });
  closeGutterInsertMenu();
}

function renderWorkspace(options) {
  applyWorkspaceView();
  var view = currentWorkspaceView();
  if (view === "calendar") {
    renderCalendarView();
    return;
  }
  if (view === "tasks") {
    renderTable();
    return;
  }
  if (view === "effort") {
    renderProjectHours();
    return;
  }
  renderGantt(options);
}
