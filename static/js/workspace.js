/* ガント／カレンダー／タスクの画面切替 */

function applyWorkspaceView() {
  var view = currentWorkspaceView();
  if (view !== "calendar" && view !== "tasks") {
    view = "gantt";
  }
  pageGantt.setAttribute("data-workspace-view", view);
  workspaceViewButtons.forEach(function (button) {
    button.setAttribute("aria-pressed", String(button.dataset.workspaceView === view));
  });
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
  renderGantt(options);
}
