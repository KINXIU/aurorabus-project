"use strict";

document.addEventListener("DOMContentLoaded", () => {
  /* ------------------------------------------------------------------------
     [A] Elements And State
     ------------------------------------------------------------------------ */

  const $ = (id) => document.getElementById(id);

  const els = {
    route: $("routeSelect"),
    direction: $("directionSelect"),
    date: $("dateInput"),
    btnSearch: $("btnSearch"),
    btnReload: $("btnReload"),
    btnSave: $("btnSave"),
    btnCancel: $("btnCancel"),
    editor: $("seatEditor"),
    editorTitle: $("editorTitle"),
    editorSummary: $("editorSummary"),
    tableArea: $("seatTableArea"),
    message: $("APTSAHPTTSseatstateMessage"),
  };

  const state = {
    routes: [],
    directions: [],
    rows: [],
    queried: false,
    lastQuery: null,
    dateMin: "",
    dateMax: "",
    skipBeforeUnload: false,
  };

  /* ------------------------------------------------------------------------
     [B] Utilities
     ------------------------------------------------------------------------ */

  const apiJson = async (payload) => {
    try {
      const res = await fetch("APTSAHPTTSseatstate.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);
      if (!data) {
        return { ok: false, message: `伺服器回應格式錯誤 HTTP ${res.status}` };
      }
      return data;
    } catch (err) {
      return { ok: false, message: `連線失敗：${err.message}` };
    }
  };

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const setMessage = (message = "", isError = false, isSuccess = false) => {
    els.message.textContent = message;
    els.message.classList.toggle("is-error", !!isError);
    els.message.classList.toggle("is-success", !!isSuccess);
  };

  const toInt = (value, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
  };

  const normalizeDateString = (value) => String(value || "").slice(0, 10);

  const normalizeTimeString = (value) => String(value || "").slice(0, 5);

  const getTaipeiToday = () => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());

    const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${map.year}-${map.month}-${map.day}`;
  };

  const addDays = (dateString, days) => {
    const [year, month, day] = dateString.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };

  const dateInEditableRange = (dateString) => {
    return dateString >= state.dateMin && dateString <= state.dateMax;
  };

  const routeStateText = (value) => {
    const stateText = String(value || "").toLowerCase();
    if (stateText === "driving") return "行駛";
    if (stateText === "stopped") return "停駛";
    if (!stateText || stateText === "unknown") return "未知";
    return value;
  };

  const routeStateClass = (value) => {
    return String(value || "").toLowerCase() === "stopped"
      ? "APTSAHPTTSseatstate-tag APTSAHPTTSseatstate-tag--stopped"
      : "APTSAHPTTSseatstate-tag";
  };

  const compareRouteID = (a, b) => {
    const pa = String(a).trim().match(/^(\d+)([A-Z]*)$/i);
    const pb = String(b).trim().match(/^(\d+)([A-Z]*)$/i);
    if (!pa || !pb) return String(a).localeCompare(String(b), "zh-Hant");
    const na = Number(pa[1]);
    const nb = Number(pb[1]);
    if (na !== nb) return na - nb;
    return (pa[2] || "").localeCompare(pb[2] || "");
  };

  const selectedRoute = () => state.routes.find((route) => route.routeID === els.route.value) || null;

  /* ------------------------------------------------------------------------
     [C] Date And Filter State
     ------------------------------------------------------------------------ */

  const setupDateRange = () => {
    const today = getTaipeiToday();
    state.dateMin = addDays(today, 3);
    state.dateMax = addDays(today, 33);
    els.date.min = state.dateMin;
    els.date.max = state.dateMax;
  };

  const validateFilters = () => {
    if (!els.route.value) return "請先選擇路線";
    if (!els.direction.value) return "請先選擇方向";
    if (!els.date.value) return "請先選擇日期";
    if (!dateInEditableRange(els.date.value)) {
      return "僅可修改今天後第 3 天至第 33 天的座位資料";
    }
    return "";
  };

  const updateSearchButton = () => {
    const error = validateFilters();
    els.btnSearch.disabled = Boolean(error);

    if (els.date.value && !dateInEditableRange(els.date.value)) {
      setMessage("僅可修改今天後第 3 天至第 33 天的座位資料", true);
    }
  };

  const hideEditor = (message = "") => {
    state.queried = false;
    state.rows = [];
    state.lastQuery = null;
    els.editor.classList.add("is-hidden");
    els.tableArea.innerHTML = "";
    els.editorTitle.textContent = "";
    els.editorSummary.textContent = "";
    setActionButtons();
    if (message) setMessage(message);
  };

  /* ------------------------------------------------------------------------
     [D] Select Loading
     ------------------------------------------------------------------------ */

  const resetSelect = (select, placeholder, disabled = true) => {
    select.innerHTML = `<option value="">${placeholder}</option>`;
    select.disabled = disabled;
  };

  const loadRoutes = async () => {
    resetSelect(els.route, "路線載入中...", true);
    resetSelect(els.direction, "請先選擇路線", true);
    hideEditor();

    const result = await apiJson({ action: "getRoutes" });
    if (!result.ok) {
      resetSelect(els.route, "路線載入失敗", true);
      setMessage(result.message || "路線載入失敗", true);
      updateSearchButton();
      return;
    }

    state.routes = Array.isArray(result.routes) ? result.routes : [];
    resetSelect(els.route, "請選擇路線", false);

    state.routes
      .sort((a, b) => compareRouteID(a.routeID, b.routeID))
      .forEach((route) => {
        const option = document.createElement("option");
        option.value = route.routeID;
        option.textContent = `${route.routeID} ${route.routename || ""}（${routeStateText(route.routestate)}）`;
        els.route.appendChild(option);
      });

    setMessage("請先選擇路線");
    updateSearchButton();
  };

  const loadDirections = async () => {
    resetSelect(els.direction, "方向載入中...", true);
    hideEditor();

    const routeID = els.route.value;
    if (!routeID) {
      resetSelect(els.direction, "請先選擇路線", true);
      setMessage("請先選擇路線");
      updateSearchButton();
      return;
    }

    const result = await apiJson({ action: "getDirections", routeID });
    if (!result.ok) {
      resetSelect(els.direction, "方向載入失敗", true);
      setMessage(result.message || "方向載入失敗", true);
      updateSearchButton();
      return;
    }

    state.directions = Array.isArray(result.directions) ? result.directions : [];
    resetSelect(els.direction, "請選擇方向", false);

    for (const direction of state.directions) {
      const value = String(direction.routedirection || "").trim();
      if (!value) continue;
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      els.direction.appendChild(option);
    }

    setMessage("請先選擇方向");
    updateSearchButton();
  };

  /* ------------------------------------------------------------------------
     [E] Row Validation And Rendering
     ------------------------------------------------------------------------ */

  const normalizeRows = (rows) => (Array.isArray(rows) ? rows : []).map((row) => ({
    id: toInt(row.id),
    routeID: String(row.routeID || ""),
    routename: String(row.routename || ""),
    routestate: String(row.routestate || "unknown"),
    routestyle: String(row.routestyle || "unknown"),
    routedirection: String(row.routedirection || ""),
    date: normalizeDateString(row.date),
    schedule: normalizeTimeString(row.schedule),
    scheduleFull: String(row.schedule || ""),
    seatlimit: toInt(row.seatlimit),
    paidOrderedCount: toInt(row.paidOrderedCount),
    seatordered: toInt(row.seatordered),
    seatremain: toInt(row.seatremain),
    calculatedSeatRemain: toInt(row.calculatedSeatRemain),
    originalSeatRemain: String(Math.max(0, toInt(row.calculatedSeatRemain))),
    newSeatRemain: String(Math.max(0, toInt(row.calculatedSeatRemain))),
  }));

  const collectRows = () => state.rows.map((row) => {
    const input = els.tableArea.querySelector(`.js-seat-input[data-id="${row.id}"]`);
    return {
      ...row,
      newSeatRemain: String(input?.value ?? row.newSeatRemain ?? ""),
    };
  });

  const rowIsDirty = (row) => String(row.newSeatRemain) !== String(row.originalSeatRemain);

  const getRowValidation = (row) => {
    const value = String(row.newSeatRemain ?? "").trim();
    const paid = toInt(row.paidOrderedCount);

    if (paid > 30) return "資料異常：已付款訂票數超過 30，請先檢查訂單資料";
    if (!/^\d+$/.test(value)) return "剩餘座位必須為整數";

    const remain = Number(value);
    if (remain < 0) return "剩餘座位不可為負數";
    if (remain > 30) return "剩餘座位不可超過 30";
    if (paid + remain > 30) return "已訂購加剩餘座位不可超過 30 人";

    return "";
  };

  const validateRows = (rows) => {
    for (const row of rows) {
      const error = getRowValidation(row);
      if (error) return error;
    }
    return "";
  };

  const hasDirtyRows = () => collectRows().some(rowIsDirty);

  const setActionButtons = () => {
    if (!state.queried) {
      els.btnSave.disabled = true;
      els.btnCancel.disabled = true;
      return;
    }

    const rows = collectRows();
    const dirty = rows.some(rowIsDirty);
    const validation = dirty ? validateRows(rows) : "";

    els.btnCancel.disabled = !dirty;
    els.btnSave.disabled = !dirty || Boolean(validation);

    if (dirty && validation) {
      setMessage(validation, true);
    } else if (dirty) {
      setMessage("已變更，尚未儲存");
    }
  };

  const renderRows = () => {
    if (!state.rows.length) {
      els.tableArea.innerHTML = `<div class="APTSAHPTTSseatstate-empty">查無符合條件的班次座位資料</div>`;
      return;
    }

    const body = state.rows.map((row) => `
      <tr class="js-seat-row" data-id="${row.id}">
        <td>${escapeHtml(row.schedule)}</td>
        <td>${row.paidOrderedCount}</td>
        <td>
          <input class="APTSAHPTTSseatstate-seat-input js-seat-input" data-id="${row.id}" type="number" inputmode="numeric" min="0" max="${Math.max(0, 30 - row.paidOrderedCount)}" step="1" value="${escapeHtml(row.newSeatRemain)}" aria-label="${escapeHtml(row.schedule)} 剩餘座位">
        </td>
      </tr>
    `).join("");

    els.tableArea.innerHTML = `
      <div class="APTSAHPTTSseatstate-table-wrap">
        <table class="APTSAHPTTSseatstate-table">
          <thead>
            <tr>
              <th>時刻</th>
              <th>已訂購</th>
              <th class="APTSAHPTTSseatstate-edit-th">剩餘座位</th>
            </tr>
          </thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    `;

    refreshRowVisuals();
  };

  const refreshRowVisuals = () => {
    const rows = collectRows();

    for (const row of rows) {
      const tr = els.tableArea.querySelector(`.js-seat-row[data-id="${row.id}"]`);
      if (!tr) continue;

      const error = getRowValidation(row);
      tr.classList.toggle("is-edited", rowIsDirty(row));
      tr.classList.toggle("is-error", Boolean(error));
    }

    state.rows = rows;
  };

  const renderEditor = (meta = {}) => {
    const route = selectedRoute();
    const titleRoute = `${els.route.value} ${route?.routename || meta.routename || ""}`.trim();
    els.editorTitle.innerHTML = `
      <span>${escapeHtml(titleRoute)}</span>
      <span>往${escapeHtml(els.direction.value)}方向</span>
      <span>${escapeHtml(els.date.value)}</span>
    `;
    els.editorSummary.innerHTML = [
      `路線狀態：<span class="${routeStateClass(route?.routestate || meta.routestate)}">${escapeHtml(routeStateText(route?.routestate || meta.routestate))}</span><br>`,
      `可編輯日期：${escapeHtml(state.dateMin)} 至 ${escapeHtml(state.dateMax)}`,
      `班次數：${state.rows.length}`,
    ].join("　");

    renderRows();
    els.editor.classList.remove("is-hidden");
    state.queried = true;
    setActionButtons();
  };

  /* ------------------------------------------------------------------------
     [F] Query And Save
     ------------------------------------------------------------------------ */

  const searchSchedules = async () => {
    const validation = validateFilters();
    if (validation) {
      setMessage(validation, true);
      updateSearchButton();
      return;
    }

    setMessage("班次座位資料查詢中...");
    const query = {
      action: "getSeatSchedules",
      routeID: els.route.value,
      routedirection: els.direction.value,
      date: els.date.value,
    };

    const result = await apiJson(query);
    if (!result.ok) {
      hideEditor("");
      setMessage(result.message || "班次座位資料查詢失敗", true);
      return;
    }

    state.lastQuery = { ...query };
    state.rows = normalizeRows(result.rows);
    renderEditor(result.meta || {});

    if (Number(result.createdCount || 0) > 0) {
      setMessage(`已自動建立 ${result.createdCount} 筆班次座位資料`);
    } else if (state.rows.length) {
      setMessage("班次座位資料已載入");
    } else {
      setMessage("查無符合條件的班次座位資料");
    }
  };

  const cancelChanges = () => {
    if (!state.queried || !hasDirtyRows()) return;
    state.rows = state.rows.map((row) => ({
      ...row,
      newSeatRemain: String(row.originalSeatRemain),
    }));
    renderRows();
    setActionButtons();
    setMessage("已取消變更", false, true);
  };

  const saveChanges = async () => {
    if (!state.queried) return;

    refreshRowVisuals();
    const rows = collectRows();
    const validation = validateRows(rows);
    if (validation) {
      setMessage(validation, true);
      setActionButtons();
      return;
    }

    const changedRows = rows
      .filter(rowIsDirty)
      .map((row) => ({
        id: row.id,
        routeID: row.routeID,
        routedirection: row.routedirection,
        date: row.date,
        schedule: row.scheduleFull || row.schedule,
        newSeatRemain: Number(row.newSeatRemain),
      }));

    if (!changedRows.length) {
      setMessage("沒有需要儲存的變更");
      setActionButtons();
      return;
    }

    els.btnSave.disabled = true;
    setMessage("座位資料更新中...");

    const result = await apiJson({
      action: "batchUpdateSeatLimit",
      rows: changedRows,
    });

    if (!result.ok) {
      setMessage(result.message || "更新失敗，請重新查詢後再試", true);
      setActionButtons();
      return;
    }

    setMessage(result.message || "座位資料已成功更新", false, true);
    alert(result.message || "座位資料已成功更新");
    await searchSchedules();
  };

  const reloadPage = () => {
    state.skipBeforeUnload = true;
    location.reload();
  };

  /* ------------------------------------------------------------------------
     [G] Events
     ------------------------------------------------------------------------ */

  els.route.addEventListener("change", loadDirections);

  els.direction.addEventListener("change", () => {
    hideEditor();
    updateSearchButton();
    if (!els.direction.value) setMessage("請先選擇方向");
  });

  els.date.addEventListener("change", () => {
    hideEditor();
    updateSearchButton();
  });

  els.btnSearch.addEventListener("click", searchSchedules);
  els.btnReload.addEventListener("click", reloadPage);
  els.btnSave.addEventListener("click", saveChanges);
  els.btnCancel.addEventListener("click", cancelChanges);

  els.tableArea.addEventListener("input", (event) => {
    if (!event.target.classList.contains("js-seat-input")) return;
    refreshRowVisuals();
    setActionButtons();
  });

  window.addEventListener("beforeunload", (event) => {
    if (state.skipBeforeUnload || !hasDirtyRows()) return;
    event.preventDefault();
    event.returnValue = "";
  });

  setupDateRange();
  resetSelect(els.route, "路線載入中...", true);
  resetSelect(els.direction, "請先選擇路線", true);
  hideEditor();
  loadRoutes();
});