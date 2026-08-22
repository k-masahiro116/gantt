/* 日付・HTML・API・ステータス表示 */

function localToday() {
  return formatDate(new Date());
}

function addDays(iso, days) {
  var parts = String(iso || "").split("-").map(Number);
  var date = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  date.setDate(date.getDate() + days);
  return formatDate(date);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDate(value) {
  var date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  var year = date.getFullYear();
  var month = String(date.getMonth() + 1).padStart(2, "0");
  var day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function setStatus(message, kind) {
  statusElement.textContent = message || "";
  statusElement.classList.remove("is-busy", "is-error");
  if (kind === "busy") {
    statusElement.classList.add("is-busy");
  } else if (kind === "error") {
    statusElement.classList.add("is-error");
  }
}

function api(path, options) {
  return fetch(path, options).then(function (response) {
    if (response.status === 204) {
      return null;
    }
    return response.json().then(function (body) {
      if (!response.ok) {
        throw new Error(body.error || "HTTP " + response.status);
      }
      return body;
    });
  });
}
