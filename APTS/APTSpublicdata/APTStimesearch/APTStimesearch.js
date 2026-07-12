"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);

  const els = {
    route: $("routeSelect"),
    day: $("daySelect"),
    editor: $("editor"),
    editorTitle: $("editorTitle"),
    editorSummary: $("editorSummary"),
    timeArea: $("timeArea"),
    btnAdd: $("btnAdd"),
    btnSave: $("btnSave"),
    btnReload: $("btnReload"),
    btnCancel: $("btnCancel"),
    message: $("APTStimesearchMessage"),
  };

  const DAY_LABELS = {
    ord: "平常日",
    holi: "例假日",
  };
  const DAY_VALUES = ["ord", "holi"];
  const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

  const state = {
    routes: [],
    availableDays: {},
    currentRouteID: "",
    currentDepday: "",
    rows: [],
    originalRows: [],
    originalSnapshot: "",
    skipBeforeUnload: false,
  };

  const apiJson = async (payload) => {
    try {
      const res = await fetch("APTStimesearch.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);
      if (!data) return { ok: false, message: `後端回傳格式錯誤 HTTP ${res.status}` };
      return data;
    } catch (err) {
      return { ok: false, message: `連線失敗：${err.message}` };
    }
  };

  const clone = (value) => JSON.parse(JSON.stringify(value ?? null));

  const setMessage = (msg, isError = false) => {
    els.message.textContent = msg || "";
    els.message.classList.toggle("is-error", !!isError);
  };

  const compareRouteID = (a, b) => {
    const pa = String(a).trim().match(/^(\d+)([A-Z]*)$/i);
    const pb = String(b).trim().match(/^(\d+)([A-Z]*)$/i);
    if (!pa || !pb) return String(a).localeCompare(String(b), "zh-Hant");
    const na = Number(pa[1]);
    const nb = Number(pb[1]);
    if (na !== nb) return na - nb;
    return (pa[2] || "").toUpperCase().localeCompare((pb[2] || "").toUpperCase());
  };

  const selectedRoute = () => state.routes.find((route) => String(route.routeID).trim() === state.currentRouteID) || null;

  const collectRowsFromDOM = () => Array.from(els.timeArea.querySelectorAll(".js-time-row")).map((row) => ({
    id: Number(row.dataset.id || 0),
    schedule: String(row.querySelector(".js-time-input")?.value || "").trim(),
  }));

  const snapshotForRows = (rows) => JSON.stringify(rows.map((row) => ({
    id: Number(row.id || 0),
    schedule: String(row.schedule || "").trim(),
  })));

  const currentSnapshot = () => snapshotForRows(collectRowsFromDOM());

  const hasPendingChanges = () => {
    if (!state.currentRouteID || !state.currentDepday) return false;
    return currentSnapshot() !== state.originalSnapshot;
  };

  const validateRows = (rows) => {
    const seen = new Set();

    for (let i = 0; i < rows.length; i += 1) {
      const schedule = String(rows[i].schedule || "").trim();
      if (!TIME_PATTERN.test(schedule)) {
        return `第 ${i + 1} 筆時間必須為 HH:mm 格式`;
      }

      if (seen.has(schedule)) {
        return "同一路線、同一發車日不可有重複時間";
      }
      seen.add(schedule);
    }

    return "";
  };

  const getValidationMessage = () => validateRows(collectRowsFromDOM());

  const setButtons = () => {
    const active = !!state.currentRouteID && !!state.currentDepday;
    const changed = hasPendingChanges();
    const validation = active ? getValidationMessage() : "";

    if (validation && changed) {
      setMessage(validation, true);
    } else if (!validation && els.message.classList.contains("is-error")) {
      setMessage("");
    }

    els.btnAdd.disabled = !active;
    els.btnSave.disabled = !active || !changed || !!validation;
    els.btnReload.disabled = !active;
    els.btnCancel.disabled = !active || !changed;
  };

  const ensureCanLeaveCurrent = (message) => {
    if (!hasPendingChanges()) return true;
    return confirm(message);
  };

  const routeDays = (routeID) => {
    const days = Array.isArray(state.availableDays[routeID]) ? state.availableDays[routeID] : [];
    const merged = new Set([...DAY_VALUES, ...days.filter((day) => DAY_VALUES.includes(day))]);
    return DAY_VALUES.filter((day) => merged.has(day));
  };

  const rebuildRouteSelect = () => {
    const currentRoute = state.currentRouteID;
    const day = state.currentDepday;

    els.route.innerHTML = `<option value="">請選擇路線</option>`;
    state.routes
      .filter((route) => !day || routeDays(String(route.routeID)).includes(day))
      .sort((a, b) => compareRouteID(a.routeID, b.routeID))
      .forEach((route) => {
        const routeID = String(route.routeID || "").trim();
        const opt = document.createElement("option");
        opt.value = routeID;
        opt.textContent = `${routeID} ${route.routename || ""}`.trim();
        els.route.appendChild(opt);
      });

    if (currentRoute && Array.from(els.route.options).some((opt) => opt.value === currentRoute)) {
      els.route.value = currentRoute;
    } else {
      state.currentRouteID = "";
      els.route.value = "";
    }
  };

  const rebuildDaySelect = () => {
    const currentDay = state.currentDepday;
    const routeID = state.currentRouteID;
    const days = routeID ? routeDays(routeID) : DAY_VALUES;

    els.day.innerHTML = `<option value="">請選擇發車日</option>`;
    days.forEach((day) => {
      const opt = document.createElement("option");
      opt.value = day;
      opt.textContent = DAY_LABELS[day] || day;
      els.day.appendChild(opt);
    });

    if (currentDay && Array.from(els.day.options).some((opt) => opt.value === currentDay)) {
      els.day.value = currentDay;
    } else {
      state.currentDepday = "";
      els.day.value = "";
    }
  };

  const syncSelectors = () => {
    rebuildRouteSelect();
    rebuildDaySelect();
  };

  const clearEditor = (message = "請選擇路線與發車日") => {
    state.rows = [];
    state.originalRows = [];
    state.originalSnapshot = "";
    els.editor.classList.add("is-hidden");
    els.timeArea.innerHTML = "";
    els.editorTitle.textContent = "";
    els.editorSummary.textContent = "";
    setButtons();
    setMessage(message);
  };

  const renderRows = () => {
    if (!state.rows.length) {
      els.timeArea.innerHTML = `<div class="APTStimesearch-empty">此路線發車日目前沒有時刻資料，可新增第一筆。</div>`;
      return;
    }

    const body = state.rows.map((row, index) => `
      <tr class="js-time-row" data-id="${row.id || 0}">
        <td>${index + 1}</td>
        <td>
          <input class="APTStimesearch-input js-time-input" type="time" step="60" value="${escapeHtml(row.schedule || "")}" required>
        </td>
        <td>
          <div class="APTStimesearch-row-actions">
            <button class="APTStimesearch-btn APTStimesearch-btn--danger js-delete-time" type="button">刪除</button>
          </div>
        </td>
      </tr>
    `).join("");

    els.timeArea.innerHTML = `
      <div class="APTStimesearch-table-wrap">
        <table class="APTStimesearch-table">
          <thead>
            <tr>
              <th>序號</th>
              <th>發車時間</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    `;
  };

  const renderEditor = () => {
    const route = selectedRoute();
    const dayText = DAY_LABELS[state.currentDepday] || state.currentDepday;
    els.editorTitle.textContent = `${state.currentRouteID} ${route?.routename || ""}`.trim();
    els.editorSummary.textContent = `${dayText}｜共 ${state.rows.length} 筆時刻`;
    renderRows();
    els.editor.classList.remove("is-hidden");
    setButtons();
  };

  const normalizeRows = (rows) => (Array.isArray(rows) ? rows : []).map((row) => ({
    id: Number(row.id || 0),
    schedule: String(row.schedule || "").slice(0, 5),
  }));

  const loadOptions = async () => {
    setMessage("路線資料載入中...");
    const r = await apiJson({ action: "list_options" });

    if (!r.ok) {
      setMessage(r.message || "路線資料載入失敗", true);
      return;
    }

    state.routes = Array.isArray(r.routes) ? r.routes : [];
    state.availableDays = r.availableDays && typeof r.availableDays === "object" ? r.availableDays : {};
    syncSelectors();
    clearEditor();
  };

  const loadDetail = async (message = "資料已載入") => {
    if (!state.currentRouteID || !state.currentDepday) {
      clearEditor();
      return;
    }

    setMessage("時刻資料載入中...");
    const r = await apiJson({
      action: "get_detail",
      routeID: state.currentRouteID,
      depday: state.currentDepday,
    });

    if (!r.ok) {
      clearEditor("");
      setMessage(r.message || "時刻資料載入失敗", true);
      return;
    }

    state.rows = normalizeRows(r.rows);
    state.originalRows = clone(state.rows);
    state.originalSnapshot = snapshotForRows(state.originalRows);
    renderEditor();
    setMessage(message);
  };

  const addRow = () => {
    if (!state.currentRouteID || !state.currentDepday) return;
    state.rows = collectRowsFromDOM();
    state.rows.push({
      id: 0,
      schedule: "",
    });
    renderEditor();
    const inputs = els.timeArea.querySelectorAll(".js-time-input");
    inputs[inputs.length - 1]?.focus();
  };

  const deleteRow = (button) => {
    const rowEl = button.closest(".js-time-row");
    if (!rowEl) return;
    const rows = Array.from(els.timeArea.querySelectorAll(".js-time-row"));
    const index = rows.indexOf(rowEl);
    state.rows = collectRowsFromDOM().filter((_row, rowIndex) => rowIndex !== index);
    renderEditor();
  };

  const cancelChanges = () => {
    if (!state.currentRouteID || !state.currentDepday || !hasPendingChanges()) return;
    if (!confirm("確定要取消目前變更？尚未儲存的內容將不會保留。")) return;
    state.rows = clone(state.originalRows);
    renderEditor();
    setMessage("已還原到載入時資料");
  };

  const reloadData = () => {
    if (!state.currentRouteID || !state.currentDepday) return;
    if (!ensureCanLeaveCurrent("目前資料尚未儲存，重新載入後變更將不會保留。確定要重新載入？")) return;
    state.skipBeforeUnload = true;
    window.location.reload();
  };

  const saveData = async () => {
    if (!state.currentRouteID || !state.currentDepday) return;

    const rows = collectRowsFromDOM();
    const validation = validateRows(rows);
    if (validation) {
      setMessage(validation, true);
      setButtons();
      return;
    }

    if (!hasPendingChanges()) {
      setMessage("資料未變動，不需要儲存", true);
      return;
    }

    const sortedRows = rows
      .map((row) => ({ schedule: row.schedule }))
      .sort((a, b) => a.schedule.localeCompare(b.schedule));

    els.btnSave.disabled = true;
    setMessage("儲存中...");

    const r = await apiJson({
      action: "save_detail",
      routeID: state.currentRouteID,
      depday: state.currentDepday,
      rows: sortedRows,
    });

    if (!r.ok) {
      setMessage(r.message || "儲存失敗", true);
      setButtons();
      return;
    }

    const savedRouteID = state.currentRouteID;
    const savedDepday = state.currentDepday;

    state.rows = normalizeRows(r.rows);
    state.originalRows = clone(state.rows);
    state.originalSnapshot = snapshotForRows(state.originalRows);
    renderEditor();
    setMessage(r.message || "時刻資料已儲存");
    alert(r.message || "時刻資料已儲存");
    await loadOptions();
    state.currentRouteID = savedRouteID;
    state.currentDepday = savedDepday;
    syncSelectors();
    await loadDetail(r.message || "時刻資料已儲存");
  };

  els.route.addEventListener("change", async () => {
    const next = els.route.value;
    if (next === state.currentRouteID) return;

    if (!ensureCanLeaveCurrent("目前資料尚未儲存，切換路線後變更將不會保留。確定要切換？")) {
      els.route.value = state.currentRouteID;
      return;
    }

    state.currentRouteID = next;
    syncSelectors();
    if (state.currentRouteID && state.currentDepday) {
      await loadDetail();
    } else {
      clearEditor();
    }
  });

  els.day.addEventListener("change", async () => {
    const next = els.day.value;
    if (next === state.currentDepday) return;

    if (!ensureCanLeaveCurrent("目前資料尚未儲存，切換發車日後變更將不會保留。確定要切換？")) {
      els.day.value = state.currentDepday;
      return;
    }

    state.currentDepday = next;
    syncSelectors();
    if (state.currentRouteID && state.currentDepday) {
      await loadDetail();
    } else {
      clearEditor();
    }
  });

  els.timeArea.addEventListener("input", () => {
    state.rows = collectRowsFromDOM();
    setButtons();
  });

  els.timeArea.addEventListener("click", (e) => {
    const deleteBtn = e.target.closest(".js-delete-time");
    if (!deleteBtn) return;
    deleteRow(deleteBtn);
  });

  els.btnAdd.addEventListener("click", addRow);
  els.btnSave.addEventListener("click", saveData);
  els.btnReload.addEventListener("click", reloadData);
  els.btnCancel.addEventListener("click", cancelChanges);

  window.addEventListener("beforeunload", (e) => {
    if (state.skipBeforeUnload) return;
    if (!hasPendingChanges()) return;
    e.preventDefault();
    e.returnValue = "";
  });

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  loadOptions();
});
