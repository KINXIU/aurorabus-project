"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);

  const els = {
    routeType: $("routeTypeSelect"),
    route: $("routeSelect"),
    editor: $("APTSticketseatchEditor"),
    routeTitle: $("routeTitle"),
    modeHint: $("modeHint"),
    dataArea: $("dataArea"),
    message: $("APTSticketseatchMessage"),
    dirGo: $("dirGo"),
    dirBack: $("dirBack"),
    btnSave: $("btnSave"),
    btnReload: $("btnReload"),
    btnCancel: $("btnCancel"),
  };

  const state = {
    routes: [],
    currentType: "",
    currentRouteID: "",
    currentRoute: null,
    currentMode: "idle",
    currentDir: "go",
    rows: [],
    stops: [],
    originalSnapshot: "",
    skipBeforeUnload: false,
  };

  const INITIAL_MESSAGE = "請選擇路線種類與路線";

  const apiJson = async (payload) => {
    try {
      const res = await fetch("APTSticketseatch.php", {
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

  const setMessage = (msg, isError = false) => {
    if (!els.message) return;
    els.message.textContent = msg || "";
    els.message.classList.toggle("is-error", !!isError);
  };

  const routeTypeOf = (route) => {
    const area = String(route?.routearea || "").trim();
    const style = String(route?.routestyle || "").trim();
    return `${area}_${style}`;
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

  const clone = (value) => JSON.parse(JSON.stringify(value ?? null));

  const normalizeStageValue = (row) => {
    const finish = Number(row.stafinishstages);
    const buffer = String(row.stabuffer ?? "").trim();

    if (["12", "23", "34"].includes(buffer)) return buffer;
    if (Number.isInteger(finish) && finish >= 1 && finish <= 4) return String(finish);
    return "";
  };
  const setButtons = (validationMessage = null) => {
    const active = state.currentMode !== "idle";
    const changed = hasPendingChanges();
    const validation = validationMessage ?? (active ? getValidationMessage() : "");
    els.btnSave.disabled = !active || !changed || !!validation;
    els.btnReload.disabled = !active;
    els.btnCancel.disabled = !active || !changed;
  };

  const setDirectionUI = () => {
    els.dirGo.checked = state.currentDir === "go";
    els.dirBack.checked = state.currentDir === "back";
  };

  const rebuildRouteSelect = (typeKey = "") => {
    const current = state.currentRouteID;
    els.route.innerHTML = `<option value="">請選擇路線</option>`;

    state.routes
      .filter((route) => !typeKey || routeTypeOf(route) === typeKey)
      .sort((a, b) => compareRouteID(a.routeID, b.routeID))
      .forEach((route) => {
        const opt = document.createElement("option");
        const routeID = String(route.routeID || "").trim();
        const start = String(route.routestart || "").trim();
        const finish = String(route.routefinish || "").trim();
        opt.value = routeID;
        opt.textContent = `${routeID} ${start}-${finish}`.trim();
        els.route.appendChild(opt);
      });

    if (current && Array.from(els.route.options).some((opt) => opt.value === current)) {
      els.route.value = current;
    }
  };

  const clearEditor = () => {
    state.currentRouteID = "";
    state.currentRoute = null;
    state.currentMode = "idle";
    state.rows = [];
    state.stops = [];
    state.originalSnapshot = "";

    els.editor.classList.add("is-hidden");
    els.routeTitle.textContent = "";
    els.modeHint.textContent = "";
    els.dataArea.innerHTML = "";

    setDirectionUI();
  };

  const ensureCanLeaveCurrent = (message) => {
    if (!hasPendingChanges()) return true;
    return confirm(message);
  };

  const modeFromType = (typeKey) => {
    if (typeKey === "NTP_city") return "NTP";
    if (typeKey === "TY_city") return "TY";
    if (typeKey === "FB_freeway") return "FB";
    return "idle";
  };

  const snapshotForRows = (mode, rows, deletedIds = []) => {
    if (mode === "NTP") {
      return JSON.stringify(rows.map((row) => ({
        id: Number(row.id),
        stageValue: String(row.stageValue || ""),
      })));
    }

    if (mode === "TY") {
      return JSON.stringify(rows.map((row) => ({
        id: Number(row.id),
        km: Number(row.km).toFixed(2),
      })));
    }

    if (mode === "FB") {
      const normalized = rows
        .filter((row) => !row.deleted)
        .map((row) => ({
          id: Number(row.id || 0),
          startNo: Number(row.startNo || 0),
          finishNo: Number(row.finishNo || 0),
          fare: Number(row.fare || 0),
        }));

      return JSON.stringify({
        rows: normalized,
        deletedIds: deletedIds.map(Number).filter((id) => id > 0).sort((a, b) => a - b),
      });
    }

    return "";
  };

  function collectRowsFromDOM() {
    if (state.currentMode === "NTP") {
      return Array.from(els.dataArea.querySelectorAll(".js-ntp-stage")).map((input) => ({
        id: Number(input.dataset.id || 0),
        stageValue: String(input.value || "").trim(),
      }));
    }

    if (state.currentMode === "TY") {
      return Array.from(els.dataArea.querySelectorAll(".js-ty-km")).map((input) => ({
        id: Number(input.dataset.id || 0),
        km: Number(input.value),
      }));
    }

    if (state.currentMode === "FB") {
      return Array.from(els.dataArea.querySelectorAll(".js-fb-row")).map((row) => ({
        id: Number(row.dataset.id || 0),
        startNo: Number(row.querySelector(".js-fb-start")?.value || 0),
        finishNo: Number(row.querySelector(".js-fb-finish")?.value || 0),
        fare: Number(row.querySelector(".js-fb-fare")?.value || 0),
        deleted: row.dataset.deleted === "1",
      }));
    }

    return [];
  }

  function currentSnapshot() {
    const rows = collectRowsFromDOM();
    const deletedIds = rows.filter((row) => row.deleted && row.id > 0).map((row) => row.id);
    return snapshotForRows(state.currentMode, rows, deletedIds);
  }

  function hasPendingChanges() {
    if (state.currentMode === "idle") return false;
    return currentSnapshot() !== state.originalSnapshot;
  }

  const NTP_STAGE_VALUES = ["1", "12", "2", "23", "3", "34", "4"];
  const NTP_FINAL_STAGE_VALUES = new Set(["1", "2", "3", "4"]);
  const NTP_BUFFER_UPPER_STAGE = {
    12: "2",
    23: "3",
    34: "4",
  };
  const stageRank = Object.fromEntries(
    NTP_STAGE_VALUES.map((value, index) => [value, index + 1])
  );

  const syncNTPStageChange = (changedSelect) => {
    const selects = Array.from(els.dataArea.querySelectorAll(".js-ntp-stage"));
    const changedIndex = selects.indexOf(changedSelect);
    if (changedIndex < 0 || !selects.length) return;

    if (changedIndex === 0) {
      changedSelect.value = "1";
      return;
    }

    if (changedIndex === selects.length - 1 && NTP_BUFFER_UPPER_STAGE[changedSelect.value]) {
      changedSelect.value = NTP_BUFFER_UPPER_STAGE[changedSelect.value];
    }

    const changedValue = changedSelect.value;
    const changedRank = stageRank[changedValue];
    if (!changedRank) return;

    for (let i = changedIndex - 1; i >= 0; i -= 1) {
      if (stageRank[selects[i].value] <= changedRank) break;
      selects[i].value = changedValue;
    }

    for (let i = changedIndex + 1; i < selects.length; i += 1) {
      if (stageRank[selects[i].value] >= changedRank) break;
      selects[i].value = changedValue;
    }

    selects[0].value = "1";

    const lastSelect = selects[selects.length - 1];
    if (NTP_BUFFER_UPPER_STAGE[lastSelect.value]) {
      lastSelect.value = NTP_BUFFER_UPPER_STAGE[lastSelect.value];
    }
  };

  const validateNTP = (rows) => {
    if (!rows.length) return "段次資料不可為空";
    if (rows[0].stageValue !== "1") return "第一筆段次必須為 1";

    const lastValue = rows[rows.length - 1].stageValue;
    if (!NTP_FINAL_STAGE_VALUES.has(lastValue)) {
      return "最後一筆必須為最大整數段次 1、2、3 或 4";
    }

    let previousRank = 0;

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const rank = stageRank[row.stageValue];

      if (!row.id || !rank) {
        return "段次只能選擇 1、12、2、23、3、34 或 4";
      }

      if (rank < previousRank) {
        return "段次順序不可中途倒退，請依 1 → 12 → 2 → 23 → 3 → 34 → 4 排列";
      }

      previousRank = rank;
    }
    return "";
  };
  const validateTY = (rows) => {
    let previous = null;

    for (let i = 0; i < rows.length; i += 1) {
      const km = Number(rows[i].km);
      if (!rows[i].id || !Number.isFinite(km) || km <= 0) {
        return "累加里程必須為大於 0 的數字";
      }

      if (previous !== null && km <= previous) {
        return `第 ${i + 1} 站累加里程必須大於前一站`;
      }

      previous = km;
    }

    return "";
  };

  const validateFB = (rows) => {
    const activeRows = rows.filter((row) => !row.deleted);
    const seen = new Set();

    for (const row of activeRows) {
      if (!Number.isFinite(row.startNo) || row.startNo <= 0) return "起站必填";
      if (!Number.isFinite(row.finishNo) || row.finishNo <= 0) return "迄站必填";
      if (row.startNo === row.finishNo) return "起站不可等於迄站";
      if (row.startNo >= row.finishNo) return "同方向下起站序必須小於迄站序";
      if (!Number.isFinite(row.fare) || row.fare <= 0 || !Number.isInteger(row.fare)) return "票價必須為大於 0 的整數";

      const key = `${row.startNo}:${row.finishNo}`;
      if (seen.has(key)) return "同一起迄區間不可重複";
      seen.add(key);
    }

    return "";
  };

  const getValidationMessage = () => {
    const rows = collectRowsFromDOM();
    if (state.currentMode === "NTP") return validateNTP(rows);
    if (state.currentMode === "TY") return validateTY(rows);
    if (state.currentMode === "FB") return validateFB(rows);
    return "";
  };

  const refreshButtonsAndValidation = () => {
    const validation = getValidationMessage();
    if (validation && hasPendingChanges()) {
      setMessage(validation, true);
    } else if (!validation && els.message.classList.contains("is-error")) {
      setMessage("");
    }
    setButtons();
  };

  const stopName = (no) => {
    const item = state.stops.find((stop) => Number(stop.stopNo) === Number(no));
    return item ? `${item.stopNo} ${item.staname}` : String(no || "");
  };

  const renderNTP = () => {
    els.modeHint.textContent = "新北市區段次模式：支援 1～4 段及 12、23、34 緩衝區；修改後會自動同步受影響區間";

    if (!state.rows.length) {
      els.dataArea.innerHTML = `<div class="APTSticketseatch-empty">此路線方向查無段次資料</div>`;
      return;
    }

    const body = state.rows.map((row, index) => {
      const options = NTP_STAGE_VALUES.map((value) => {
        const disabled = index === state.rows.length - 1 && !!NTP_BUFFER_UPPER_STAGE[value];
        return `<option value="${value}"${row.stageValue === value ? " selected" : ""}${disabled ? " disabled" : ""}>${value}</option>`;
      }).join("");

      return `
        <tr>
          <td>${index + 1}</td>
          <td>${row.finishNo}</td>
          <td class="APTSticketseatch-stop-name">${escapeHtml(row.stationName || stopName(row.finishNo))}</td>
          <td>
            <select class="APTSticketseatch-select js-ntp-stage" data-id="${row.id}"${index === 0 ? " disabled" : ""}>
              ${options}
            </select>
          </td>
        </tr>
      `;
    }).join("");

    els.dataArea.innerHTML = `
      <div class="APTSticketseatch-table-wrap">
        <table class="APTSticketseatch-table">
          <thead>
            <tr>
              <th>#</th>
              <th>站序</th>
              <th>站點</th>
              <th>段次</th>
            </tr>
          </thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    `;
  };
  const renderTY = () => {
    els.modeHint.textContent = "桃園市區累加里程模式：每站里程必須大於前一站，且小於下一站";

    if (!state.rows.length) {
      els.dataArea.innerHTML = `<div class="APTSticketseatch-empty">此路線方向查無里程資料</div>`;
      return;
    }

    const body = state.rows.map((row, index) => {
      const prev = index > 0 ? Number(state.rows[index - 1].km) : 0;
      const next = index < state.rows.length - 1 ? Number(state.rows[index + 1].km) : null;
      const range = next == null ? `大於 ${prev.toFixed(2)}` : `${(prev + 0.01).toFixed(2)} ~ ${(next - 0.01).toFixed(2)}`;

      return `
        <tr>
          <td>${index + 1}</td>
          <td>${row.finishNo}</td>
          <td class="APTSticketseatch-stop-name">${escapeHtml(row.stationName || stopName(row.finishNo))}</td>
          <td>
            <input class="APTSticketseatch-input js-ty-km" data-id="${row.id}" type="number" min="0.01" step="0.01" value="${Number(row.km).toFixed(2)}">
          </td>
          <td>${range}</td>
        </tr>
      `;
    }).join("");

    els.dataArea.innerHTML = `
      <div class="APTSticketseatch-table-wrap">
        <table class="APTSticketseatch-table">
          <thead>
            <tr>
              <th>#</th>
              <th>站序</th>
              <th>站點</th>
              <th>累加里程</th>
              <th>可輸入範圍</th>
            </tr>
          </thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    `;
  };

  const fbStopOptions = (selected) => state.stops.map((stop) => (
    `<option value="${stop.stopNo}"${Number(selected) === Number(stop.stopNo) ? " selected" : ""}>${escapeHtml(stop.stopNo + " " + stop.staname)}</option>`
  )).join("");

  const renderFB = () => {
    els.modeHint.textContent = "國道客運售票區間模式：起站、迄站與全票票價皆必填；同方向不可重複";

    const activeRows = state.rows.filter((row) => !row.deleted);
    const body = state.rows.map((row, index) => `
      <tr class="js-fb-row${row.deleted ? " is-hidden" : ""}" data-id="${row.id || ""}" data-deleted="${row.deleted ? "1" : "0"}">
        <td>${index + 1}</td>
        <td>
          <select class="APTSticketseatch-select js-fb-start">
            <option value="">請選擇起站</option>
            ${fbStopOptions(row.startNo)}
          </select>
        </td>
        <td>
          <select class="APTSticketseatch-select js-fb-finish">
            <option value="">請選擇迄站</option>
            ${fbStopOptions(row.finishNo)}
          </select>
        </td>
        <td>
          <input class="APTSticketseatch-input js-fb-fare" type="number" min="1" step="1" value="${row.fare || ""}">
        </td>
        <td>
          <div class="APTSticketseatch-row-actions">
            <button class="APTSticketseatch-btn APTSticketseatch-btn--danger APTSticketseatch-btn--small js-delete-fb" type="button">刪除</button>
          </div>
        </td>
      </tr>
    `).join("");

    els.dataArea.innerHTML = `
      ${activeRows.length ? "" : `<div class="APTSticketseatch-empty">此方向目前查無售票區間，可新增第一筆</div>`}
      <div class="APTSticketseatch-fb-tools">
        <button id="btnAddFBRow" class="APTSticketseatch-btn" type="button">新增售票區間</button>
      </div>
      <div class="APTSticketseatch-table-wrap${activeRows.length ? "" : " is-hidden"}">
        <table class="APTSticketseatch-table">
          <thead>
            <tr>
              <th>#</th>
              <th>起站</th>
              <th>迄站</th>
              <th>全票票價</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    `;
  };

  const renderEditor = () => {
    const route = state.currentRoute || {};
    els.routeTitle.textContent = `${route.routeID || ""} ${route.routestart || ""}-${route.routefinish || ""}`.trim();
    setDirectionUI();

    if (state.currentMode === "NTP") renderNTP();
    if (state.currentMode === "TY") renderTY();
    if (state.currentMode === "FB") renderFB();

    els.editor.classList.remove("is-hidden");
    setButtons();
  };

  const setOriginalSnapshotFromState = () => {
    state.originalSnapshot = snapshotForRows(state.currentMode, state.rows, []);
  };

  const normalizeRowsFromDetail = (data) => {
    if (data.mode === "NTP") {
      return (data.rows || []).map((row) => ({
        ...row,
        stageValue: normalizeStageValue(row),
      }));
    }

    if (data.mode === "TY") {
      return (data.rows || []).map((row) => ({
        ...row,
        km: Number(row.km || 0),
      }));
    }

    if (data.mode === "FB") {
      return (data.rows || []).map((row) => ({
        ...row,
        startNo: Number(row.startNo || 0),
        finishNo: Number(row.finishNo || 0),
        fare: Number(row.fare || 0),
        deleted: false,
      }));
    }

    return [];
  };

  async function loadDetail() {
    if (!state.currentRouteID || !state.currentType) {
      clearEditor();
      return;
    }

    setMessage("資料載入中…");

    const r = await apiJson({
      action: "get_detail",
      routeID: state.currentRouteID,
      direction: state.currentDir,
    });

    if (!r.ok) {
      clearEditor();
      setMessage(r.message || "資料載入失敗", true);
      return;
    }

    state.currentRoute = r.route || state.currentRoute;
    state.currentMode = r.mode || modeFromType(state.currentType);
    state.stops = Array.isArray(r.stops) ? r.stops : [];
    state.rows = normalizeRowsFromDetail(r);
    setOriginalSnapshotFromState();
    renderEditor();

    if (state.currentMode === "FB" && state.rows.length === 0) {
      setMessage("此方向目前沒有售票區間，可新增資料");
    } else {
      setMessage("資料已載入");
    }
  }

  async function loadOptions() {
    setMessage("路線資料載入中…");
    const r = await apiJson({ action: "list_options" });

    if (!r.ok) {
      setMessage(r.message || "路線資料載入失敗", true);
      return;
    }

    state.routes = Array.isArray(r.routes) ? r.routes : [];
    rebuildRouteSelect("");
    setMessage(INITIAL_MESSAGE);
    setButtons();
  }

  const syncRouteByType = (typeKey) => {
    state.currentType = typeKey;
    state.currentRouteID = "";
    state.currentRoute = null;
    els.route.value = "";
    rebuildRouteSelect(typeKey);
    clearEditor();
  };

  const selectRoute = async (routeID) => {
    const route = state.routes.find((item) => String(item.routeID) === String(routeID));

    if (!route) {
      clearEditor();
      setMessage(INITIAL_MESSAGE);
      return;
    }

    const typeKey = routeTypeOf(route);
    state.currentType = typeKey;
    state.currentRouteID = String(route.routeID || "").trim();
    state.currentRoute = route;
    state.currentDir = "go";

    els.routeType.value = typeKey;
    rebuildRouteSelect(typeKey);
    els.route.value = state.currentRouteID;

    await loadDetail();
  };

  const saveData = async () => {
    if (state.currentMode === "idle") return;

    const validation = getValidationMessage();
    if (validation) {
      setMessage(validation, true);
      return;
    }

    if (!hasPendingChanges()) {
      setMessage("資料未變動，不需要儲存", true);
      return;
    }

    const rows = collectRowsFromDOM();
    const actionMap = {
      NTP: "save_ntp",
      TY: "save_ty",
      FB: "save_fb",
    };

    els.btnSave.disabled = true;
    setMessage("儲存中…");

    const r = await apiJson({
      action: actionMap[state.currentMode],
      routeID: state.currentRouteID,
      direction: state.currentDir,
      rows,
    });

    if (!r.ok) {
      setMessage(r.message || "儲存失敗", true);
      setButtons();
      return;
    }

    const successMessage = r.message || "儲存成功";
    await loadDetail();
    setMessage(successMessage);
    alert(successMessage);
  };

  const reloadData = () => {
    if (!state.currentRouteID) return;
    if (!ensureCanLeaveCurrent("目前資料尚未儲存，重新載入後變更將不會保留確定要重新載入？")) return;
    state.skipBeforeUnload = true;
    window.location.reload();
  };

  const cancelChanges = () => {
    if (!state.currentRouteID || !hasPendingChanges()) return;
    if (!confirm("確定要取消目前變更？尚未儲存的內容將不會保留")) return;
    loadDetail();
  };

  const addFBRow = () => {
    const currentRows = collectRowsFromDOM();
    const deletedRows = currentRows.filter((row) => row.deleted);
    state.rows = currentRows.filter((row) => !row.deleted);
    state.rows.push({
      id: 0,
      startNo: "",
      finishNo: "",
      fare: "",
      deleted: false,
    });
    state.rows.push(...deletedRows);
    renderFB();
    refreshButtonsAndValidation();
  };

  const deleteFBRow = (button) => {
    const rowEl = button.closest(".js-fb-row");
    if (!rowEl) return;

    const id = Number(rowEl.dataset.id || 0);
    if (id > 0) {
      rowEl.dataset.deleted = "1";
      rowEl.classList.add("is-hidden");
    } else {
      rowEl.remove();
    }

    if (!els.dataArea.querySelector(".js-fb-row:not(.is-hidden)")) {
      const tableWrap = els.dataArea.querySelector(".APTSticketseatch-table-wrap");
      tableWrap?.classList.add("is-hidden");
    }

    refreshButtonsAndValidation();
  };

  els.routeType?.addEventListener("change", () => {
    const next = els.routeType.value;
    if (!ensureCanLeaveCurrent("目前資料尚未儲存，切換路線種類後變更將不會保留確定要切換？")) {
      els.routeType.value = state.currentType;
      return;
    }

    syncRouteByType(next);
    setMessage(next ? "請選擇路線" : INITIAL_MESSAGE);
  });

  els.route?.addEventListener("change", async () => {
    const next = els.route.value;
    if (!ensureCanLeaveCurrent("目前資料尚未儲存，切換路線後變更將不會保留確定要切換？")) {
      els.route.value = state.currentRouteID;
      return;
    }

    if (!next) {
      clearEditor();
      setMessage("請選擇路線");
      return;
    }

    await selectRoute(next);
  });

  for (const radio of [els.dirGo, els.dirBack]) {
    radio?.addEventListener("change", async () => {
      if (!radio.checked) return;
      const next = radio.value;

      if (!ensureCanLeaveCurrent("目前資料尚未儲存，切換方向後變更將不會保留確定要切換？")) {
        setDirectionUI();
        return;
      }

      state.currentDir = next;
      await loadDetail();
    });
  }

  els.dataArea?.addEventListener("input", refreshButtonsAndValidation);
  els.dataArea?.addEventListener("change", (e) => {
    const stageSelect = e.target.closest(".js-ntp-stage");
    if (stageSelect) syncNTPStageChange(stageSelect);
    refreshButtonsAndValidation();
  });
  els.dataArea?.addEventListener("click", (e) => {
    const addBtn = e.target.closest("#btnAddFBRow");
    const deleteBtn = e.target.closest(".js-delete-fb");

    if (addBtn) {
      addFBRow();
      return;
    }

    if (deleteBtn) {
      deleteFBRow(deleteBtn);
    }
  });

  els.btnSave?.addEventListener("click", saveData);
  els.btnReload?.addEventListener("click", reloadData);
  els.btnCancel?.addEventListener("click", cancelChanges);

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