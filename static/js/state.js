/* 共有状態と DOM 参照 */

var PROJECT_STORAGE_KEY = "gantt.projectId";
var TIMELINE_STORAGE_KEY = "gantt.timelineOpen";
var UNDO_MS = 15000;
var PATCH_DEBOUNCE_MS = 250;
var ganttInstance = null;
var tasks = [];
var daysOff = [];
var projects = [];
var currentProjectId = window.localStorage.getItem(PROJECT_STORAGE_KEY) || "";
var selectedId = null;
var chartElement = document.getElementById("gantt-chart");
var loadingElement = document.getElementById("loading");
var statusElement = document.getElementById("status");
var undoBtn = document.getElementById("undo-btn");
var viewButtons = Array.prototype.slice.call(document.querySelectorAll("[data-view-mode]"));
var form = document.getElementById("task-form");
var formHeading = document.getElementById("form-heading");
var saveButton = document.getElementById("save-button");
var cancelButton = document.getElementById("cancel-button");
var tableBody = document.getElementById("task-table-body");
var tableWrap = document.getElementById("task-table-wrap");
var taskEmpty = document.getElementById("task-empty");
var currentViewMode = "Week";
var confirmedDepIds = [];
var cdDropdown = document.getElementById("cd-dropdown");
var cdTrigger = document.getElementById("cd-trigger");
var cdTriggerText = document.getElementById("cd-trigger-text");
var cdPanel = document.getElementById("cd-panel");
var cdList = document.getElementById("cd-list");
var cdResultBody = document.getElementById("cd-result-body");
var taskModal = document.getElementById("task-modal");
var taskPopup = document.getElementById("task-popup");
var taskPopupTitle = document.getElementById("task-popup-title");
var taskPopupSubtitle = document.getElementById("task-popup-subtitle");
var taskPopupDetails = document.getElementById("task-popup-details");
var taskPopupEdit = document.getElementById("task-popup-edit");
var openAddModalBtn = document.getElementById("open-add-modal");
var modalCloseBtn = document.getElementById("modal-close-btn");
var scrollTodayBtn = document.getElementById("scroll-today-btn");
var projectSelect = document.getElementById("project-select");
var addProjectBtn = document.getElementById("add-project-btn");
var pageDashboard = document.getElementById("page-dashboard");
var pageEffort = document.getElementById("page-effort");
var pageUsers = document.getElementById("page-users");
var pageProjects = document.getElementById("page-projects");
var pageGantt = document.getElementById("page-gantt");
var timelineToggle = document.getElementById("timeline-toggle");
var timelineStream = document.getElementById("timeline-stream");
var timelineEmpty = document.getElementById("timeline-empty");
var dashTodayLabel = document.getElementById("dash-today-label");
var dashStatus = document.getElementById("dash-status");
var dashEmpty = document.getElementById("dash-empty");
var dashContent = document.getElementById("dash-content");
var projectMenuBtn = document.getElementById("project-menu-btn");
var projectMenuPanel = document.getElementById("project-menu-panel");
var renameProjectBtn = document.getElementById("rename-project-btn");
var duplicateProjectBtn = document.getElementById("duplicate-project-btn");
var exportCsvBtn = document.getElementById("export-csv-btn");
var deleteProjectBtn = document.getElementById("delete-project-btn");
var projectModal = document.getElementById("project-modal");
var projectForm = document.getElementById("project-form");
var projectFormHeading = document.getElementById("project-form-heading");
var projectEditId = document.getElementById("project-edit-id");
var projectNameInput = document.getElementById("project-name");
var projectSaveBtn = document.getElementById("project-save-btn");
var projectCancelBtn = document.getElementById("project-cancel-btn");
var projectModalCloseBtn = document.getElementById("project-modal-close-btn");
var ganttGutter = document.getElementById("gantt-gutter");
var gutterInsertMenu = document.getElementById("gutter-insert-menu");
var gutterInsertTrigger = null;
var pendingInsertIndex = null;
var workspaceViewButtons = Array.prototype.slice.call(document.querySelectorAll("button[data-workspace-view]"));
var calYearEl = document.getElementById("cal-year");
var calMonthEl = document.getElementById("cal-month");
var calGrid = document.getElementById("cal-grid");
var calList = document.getElementById("cal-list");
var calOverlay = document.getElementById("cal-overlay");
var calDialogTitle = document.getElementById("cal-dialog-title");
var calDialogEvents = document.getElementById("cal-dialog-events");
var calDialogHoliday = document.getElementById("cal-dialog-holiday");
var calDialogEmpty = document.getElementById("cal-dialog-empty");
var calAddLeaveBtn = document.getElementById("cal-add-leave");
var calAddHolidayBtn = document.getElementById("cal-add-holiday");
var calDialogOffs = document.getElementById("cal-dialog-offs");
var taskRowType = document.getElementById("task-row-type");
var taskWorkFields = document.getElementById("task-work-fields");
var calYear = null;
var calMonth = null;
var calDialogDate = null;
var editingOffId = null;
var holidays = {};
var holidaysPromise = null;
var DAYS_JA = ["日", "月", "火", "水", "木", "金", "土"];
var FALLBACK_HOLIDAYS = {
  "2026-01-01": "元日",
  "2026-01-12": "成人の日",
  "2026-02-11": "建国記念の日",
  "2026-02-23": "天皇誕生日",
  "2026-03-20": "春分の日",
  "2026-04-29": "昭和の日",
  "2026-05-03": "憲法記念日",
  "2026-05-04": "みどりの日",
  "2026-05-05": "こどもの日",
  "2026-05-06": "振替休日",
  "2026-07-20": "海の日",
  "2026-08-11": "山の日",
  "2026-09-21": "敬老の日",
  "2026-09-23": "秋分の日",
  "2026-10-12": "スポーツの日",
  "2026-11-03": "文化の日",
  "2026-11-23": "勤労感謝の日"
};
var GANTT_HEADER_HEIGHT = 85;
var GANTT_BAR_HEIGHT = 26;
var GANTT_PADDING = 14;
var GANTT_ROW_HEIGHT = GANTT_BAR_HEIGHT + GANTT_PADDING;
var DRAG_MOVE_PX = 8;
var ganttPointerDownAt = 0;
var ganttPointerX = 0;
var ganttPointerY = 0;
var ganttPointerMoved = false;
var suppressTaskModalBackdrop = false;
var undoTimer = null;
var undoRestore = null;
var patchTimers = {};
var pendingPatches = {};
