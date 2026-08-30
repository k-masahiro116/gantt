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
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return "";
    }
    var year = value.getFullYear();
    var month = String(value.getMonth() + 1).padStart(2, "0");
    var day = String(value.getDate()).padStart(2, "0");
    return year + "-" + month + "-" + day;
  }
  var text = String(value || "").trim();
  var match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return match[1] + "-" + match[2] + "-" + match[3];
  }
  return "";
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

function csrfToken() {
  var meta = document.querySelector('meta[name="csrf-token"]');
  return meta ? meta.getAttribute("content") || "" : "";
}

function api(path, options) {
  options = options || {};
  var headers = Object.assign({}, options.headers || {});
  var method = String(options.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    headers["X-CSRFToken"] = csrfToken();
  }
  options.headers = headers;
  return fetch(path, options).then(function (response) {
    if (response.status === 401 && path !== "/api/session") {
      window.location.href = "/login";
      throw new Error("ログインしてください");
    }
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

function downloadProjectCsv(projectId, name) {
  return fetch("/api/projects/" + encodeURIComponent(projectId) + "/csv").then(function (response) {
    if (response.status === 401) {
      window.location.href = "/login";
      throw new Error("ログインしてください");
    }
    if (!response.ok) {
      return response.json().then(function (body) {
        throw new Error(body.error || "HTTP " + response.status);
      });
    }
    return response.blob().then(function (blob) {
      var url = URL.createObjectURL(blob);
      var link = document.createElement("a");
      link.href = url;
      link.download = (name || "project") + ".csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    });
  });
}
