"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);

  const els = {
    routeType: $("routeTypeFilter"),
    keyword: $("routeKeyword"),
    routeSummary: $("routeSummary"),
    routeList: $("routeList"),
    emptyEditor: $("emptyEditor"),
    editorContent: $("editorContent"),
    routeTitle: $("routeTitle"),
    dirGo: $("dirGo"),
    dirBack: $("dirBack"),
    modeState: $("modeState"),
    modeStops: $("modeStops"),
    dataArea: $("dataArea"),
    btnSave: $("btnSave"),
    btnReload: $("btnReload"),
    btnCancel: $("btnCancel"),
    message: $("APTSrouteseatchMessage"),
  };

  const ROUTE_TYPE_LABELS = {
    NTP_city: "新北市區",
    TY_city: "桃園市區",
    FB_freeway: "國道客運",
  };

  const state = {
    routes: [],
    selectedRouteID: "",
    route: null,
    direction: "go",
    mode: "state",
    draft: null,
    originalDraft: null,
    originalSnapshot: "",
  };

  const apiJson = async (payload) => {
    try {
      const res = await fetch("APTSrouteseatch.php", {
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
    if (!els.message) return;
    els.message.textContent = msg || "";
    els.message.classList.toggle("is-error", !!isError);
  };

  const routeTypeOf = (route) => {
    const area = String(route?.routearea || "").trim();
    const style = String(route?.routestyle || "").trim();
    return `${area}_${style}`;
  };

  const routeTypeLabel = (route) => ROUTE_TYPE_LABELS[routeTypeOf(route)] || "其他";

  const routeStateLabel = (value) => {
    if (value === "driving") return "營運中";
    if (value === "stopped") return "停駛";
    return "未設定";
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

  const currentSnapshot = () => JSON.stringify({
    routeState: state.draft?.routeState || "",
    stops: (state.draft?.stops || []).map((stop) => ({
      id: Number(stop.id),
      staname: String(stop.staname || "").trim(),
    })),
  });

  const hasPendingChanges = () => {
    if (!state.selectedRouteID || !state.draft) return false;
    return currentSnapshot() !== state.originalSnapshot;
  };

  const ensureCanLeaveCurrent = (message) => {
    if (!hasPendingChanges()) return true;
    return confirm(message);
  };

  const validateDraft = () => {
    if (!state.selectedRouteID || !state.draft) return "";

    if (!["driving", "stopped"].includes(state.draft.routeState)) {
      return "路線狀態必須為營運中或停駛";
    }

    for (const stop of state.draft.stops || []) {
      const name = String(stop.staname || "").trim();
      if (!stop.id || name === "") return "站點名稱不可空白";
      if (name.length > 100) return "站點名稱不可超過 100 個字";
    }

    return "";
  };

  const isLocalValidationMessage = (msg) => [
    "路線狀態必須為營運中或停駛",
    "站點名稱不可空白",
    "站點名稱不可超過 100 個字",
  ].includes(msg);

  const setButtons = () => {
    const active = !!state.selectedRouteID;
    const changed = hasPendingChanges();
    const validation = validateDraft();
    if (validation && changed) {
      setMessage(validation, true);
    } else if (!validation && isLocalValidationMessage(els.message.textContent)) {
      setMessage("");
    }
    els.btnSave.disabled = !active || !changed || !!validation;
    els.btnReload.disabled = !active;
    els.btnCancel.disabled = !active || !changed;
  };

  const filteredRoutes = () => {
    const type = els.routeType.value;
    const keyword = els.keyword.value.trim().toLowerCase();

    return state.routes
      .filter((route) => !type || routeTypeOf(route) === type)
      .filter((route) => {
        if (!keyword) return true;
        const haystack = `${route.routeID || ""} ${route.routename || ""}`.toLowerCase();
        return haystack.includes(keyword);
      })
      .sort((a, b) => compareRouteID(a.routeID, b.routeID));
  };

  const renderRouteList = () => {
    const routes = filteredRoutes();
    const total = state.routes.length;
    els.routeSummary.textContent = `顯示 ${routes.length} / ${total} 條路線`;

    if (!routes.length) {
      els.routeList.innerHTML = `<div class="APTSrouteseatch-empty-editor">查無符合條件的路線</div>`;
      return;
    }

    els.routeList.innerHTML = routes.map((route) => {
      const routeID = String(route.routeID || "").trim();
      const isActive = routeID === state.selectedRouteID;
      return `
        <button class="APTSrouteseatch-route-card js-route-card${isActive ? " is-active" : ""}" type="button" data-route-id="${escapeHtml(routeID)}">
          <span class="APTSrouteseatch-route-main">
            <span class="APTSrouteseatch-route-id">${escapeHtml(routeID)}</span>
            <span class="APTSrouteseatch-route-state">${escapeHtml(routeStateLabel(route.routestate))}</span>
          </span>
          <span class="APTSrouteseatch-route-name">${escapeHtml(route.routename || "")}</span>
          <span class="APTSrouteseatch-route-meta">${escapeHtml(routeTypeLabel(route))}｜${escapeHtml(route.routestart || "")}-${escapeHtml(route.routefinish || "")}</span>
        </button>
      `;
    }).join("");
  };

  const syncRouteIntoList = (route) => {
    if (!route?.routeID) return;
    const routeID = String(route.routeID).trim();
    const index = state.routes.findIndex((item) => String(item.routeID).trim() === routeID);
    if (index >= 0) {
      state.routes[index] = { ...state.routes[index], ...route };
    }
  };

  const setEditorVisible = (visible) => {
    els.emptyEditor.classList.toggle("is-hidden", visible);
    els.editorContent.classList.toggle("is-hidden", !visible);
  };

  const setDirectionUI = () => {
    els.dirGo.checked = state.direction === "go";
    els.dirBack.checked = state.direction === "back";
  };

  const setModeUI = () => {
    for (const button of [els.modeState, els.modeStops]) {
      const active = button.dataset.mode === state.mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }
  };

  const setOriginalDraft = () => {
    state.originalDraft = clone(state.draft);
    state.originalSnapshot = currentSnapshot();
  };

  const renderStatusMode = () => {
    const checked = state.draft?.routeState === "driving";
    const statusText = routeStateLabel(state.draft?.routeState);

    els.dataArea.innerHTML = `
      <div class="APTSrouteseatch-status-card">
        <p class="APTSrouteseatch-status-text">目前狀態：${escapeHtml(statusText)}</p>
        <label class="APTSrouteseatch-switch">
          <input id="routeStateSwitch" class="js-route-state" type="checkbox"${checked ? " checked" : ""}>
          <span class="APTSrouteseatch-switch-track" aria-hidden="true"></span>
          <span>${checked ? "營運中" : "停駛"}</span>
        </label>
      </div>
    `;
  };

  const renderStopsMode = () => {
    const stops = state.draft?.stops || [];

    if (!stops.length) {
      els.dataArea.innerHTML = `<div class="APTSrouteseatch-empty-editor">此方向查無站點資料</div>`;
      return;
    }

    const body = stops.map((stop) => `
      <tr>
        <td>${escapeHtml(stop.stopNo)}</td>
        <td class="APTSrouteseatch-stop-name-cell">
          <input class="APTSrouteseatch-input APTSrouteseatch-stop-input js-stop-name" type="text" data-id="${stop.id}" value="${escapeHtml(stop.staname || "")}" maxlength="100">
        </td>
        <td>
          <span class="APTSrouteseatch-badge${stop.isBidirectional ? " APTSrouteseatch-badge--both" : ""}">
            ${stop.isBidirectional ? "雙向" : "單向"}
          </span>
        </td>
      </tr>
    `).join("");

    els.dataArea.innerHTML = `
      <div class="APTSrouteseatch-table-wrap">
        <table class="APTSrouteseatch-table">
          <thead>
            <tr>
              <th>站序</th>
              <th>站點名稱</th>
              <th>設站</th>
            </tr>
          </thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    `;
  };

  const renderEditor = () => {
    if (!state.selectedRouteID || !state.route || !state.draft) {
      setEditorVisible(false);
      setButtons();
      return;
    }

    els.routeTitle.textContent = `${state.route.routeID || ""} ${state.route.routename || ""}`.trim();
    setEditorVisible(true);
    setDirectionUI();
    setModeUI();

    if (state.mode === "state") {
      renderStatusMode();
    } else {
      renderStopsMode();
    }

    setButtons();
  };

  const loadRoutes = async () => {
    setMessage("路線資料載入中...");
    const r = await apiJson({ action: "list_routes" });

    if (!r.ok) {
      setMessage(r.message || "路線資料載入失敗", true);
      return;
    }

    state.routes = Array.isArray(r.routes) ? r.routes : [];
    renderRouteList();
    setMessage("請從左側選擇路線");
  };

  const loadDetail = async (message = "資料已載入") => {
    if (!state.selectedRouteID) return;

    setMessage("資料載入中...");
    const r = await apiJson({
      action: "get_detail",
      routeID: state.selectedRouteID,
      direction: state.direction,
    });

    if (!r.ok) {
      setMessage(r.message || "資料載入失敗", true);
      return;
    }

    state.route = r.route || null;
    state.draft = {
      routeState: String(r.route?.routestate || "").trim(),
      stops: Array.isArray(r.stops) ? r.stops : [],
    };

    syncRouteIntoList(state.route);
    setOriginalDraft();
    renderRouteList();
    renderEditor();
    setMessage(message);
  };

  const selectRoute = async (routeID) => {
    if (!routeID || routeID === state.selectedRouteID) return;
    if (!ensureCanLeaveCurrent("目前資料尚未儲存，切換路線後變更將不會保留。確定要切換？")) {
      renderRouteList();
      return;
    }

    state.selectedRouteID = routeID;
    state.direction = "go";
    state.mode = "state";
    state.route = state.routes.find((route) => String(route.routeID).trim() === routeID) || null;
    renderRouteList();
    renderEditor();
    await loadDetail();
  };

  const reloadData = async () => {
    if (!state.selectedRouteID) return;
    if (!ensureCanLeaveCurrent("目前資料尚未儲存，重新載入後變更將不會保留。確定要重新載入？")) return;
    await loadDetail("資料已重新載入");
  };

  const cancelChanges = () => {
    if (!state.selectedRouteID || !hasPendingChanges()) return;
    if (!confirm("確定要取消目前變更？尚未儲存的內容將不會保留。")) return;
    state.draft = clone(state.originalDraft);
    renderEditor();
    setMessage("已還原到載入時資料");
  };

  const saveData = async () => {
    if (!state.selectedRouteID || !state.draft) return;

    const validation = validateDraft();
    if (validation) {
      setMessage(validation, true);
      setButtons();
      return;
    }

    if (!hasPendingChanges()) {
      setMessage("資料未變動，不需要儲存", true);
      return;
    }

    els.btnSave.disabled = true;
    setMessage("儲存中...");

    const r = await apiJson({
      action: "save_detail",
      routeID: state.selectedRouteID,
      direction: state.direction,
      routeState: state.draft.routeState,
      stops: state.draft.stops,
    });

    if (!r.ok) {
      setMessage(r.message || "儲存失敗", true);
      setButtons();
      return;
    }

    const successMessage = r.message || "儲存成功";
    await loadDetail(successMessage);
    alert(successMessage);
  };

  els.routeType?.addEventListener("change", renderRouteList);
  els.keyword?.addEventListener("input", renderRouteList);

  els.routeList?.addEventListener("click", (e) => {
    const card = e.target.closest(".js-route-card");
    if (!card) return;
    selectRoute(String(card.dataset.routeId || "").trim());
  });

  for (const radio of [els.dirGo, els.dirBack]) {
    radio?.addEventListener("change", async () => {
      if (!radio.checked) return;
      const next = radio.value;
      if (next === state.direction) return;

      if (!ensureCanLeaveCurrent("目前資料尚未儲存，切換方向後變更將不會保留。確定要切換？")) {
        setDirectionUI();
        return;
      }

      state.direction = next;
      await loadDetail();
    });
  }

  for (const button of [els.modeState, els.modeStops]) {
    button?.addEventListener("click", () => {
      state.mode = button.dataset.mode || "state";
      renderEditor();
    });
  }

  els.dataArea?.addEventListener("change", (e) => {
    const stateSwitch = e.target.closest(".js-route-state");
    if (!stateSwitch || !state.draft) return;
    state.draft.routeState = stateSwitch.checked ? "driving" : "stopped";
    renderStatusMode();
    setButtons();
  });

  els.dataArea?.addEventListener("input", (e) => {
    const input = e.target.closest(".js-stop-name");
    if (!input || !state.draft) return;
    const id = Number(input.dataset.id || 0);
    const stop = state.draft.stops.find((item) => Number(item.id) === id);
    if (stop) stop.staname = input.value;
    setButtons();
  });

  els.btnSave?.addEventListener("click", saveData);
  els.btnReload?.addEventListener("click", reloadData);
  els.btnCancel?.addEventListener("click", cancelChanges);

  window.addEventListener("beforeunload", (e) => {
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

  loadRoutes();
});
