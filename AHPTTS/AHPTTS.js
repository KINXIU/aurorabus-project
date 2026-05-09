/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTBRD.js
用途：AHPTTS 第 2 步｜訂票路線、方向與日期選擇
流程：
1) 讀取 AuroraBusState 會員登入狀態
2) fetch AHPTTSbookingdata.php 取得國道路線、票價、座位、年份日期、時刻表
3) 僅顯示 routearea = FB、routestyle = freeway、feetickettype = all / purchase tickets
4) routestate = driving 且 3～33 天內有可訂座位才可點選
5) stopped 或 3～33 天內無可訂座位時灰色顯示且不可點選
6) 未選路線前，日期區顯示「請先選擇要訂購的路線」
7) 選路線後顯示順行 / 逆行方向，預設順行，並依路線方向顯示可訂日期
8) 按下一步時 fetch AHPTTSbookingvalue.php 暫存第 2 步資料
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const routeListEl = document.getElementById("AHPTTSBRDRouteList");
  const directionSectionEl = document.getElementById("AHPTTSBRDDirectionSection");
  const directionInEl = document.getElementById("AHPTTSBRDRouteDirectionIn");
  const directionOutEl = document.getElementById("AHPTTSBRDRouteDirectionOut");
  const directionInTextEl = document.getElementById("AHPTTSBRDRouteDirectionInText");
  const directionOutTextEl = document.getElementById("AHPTTSBRDRouteDirectionOutText");

  const dateHintEl = document.getElementById("AHPTTSBRDDateHint");
  const dateListEl = document.getElementById("AHPTTSBRDDateList");
  const summaryBoxEl = document.getElementById("AHPTTSBRDSummaryBox");
  const messageEl = document.getElementById("AHPTTSBRDMessage");
  const nextBtn = document.getElementById("AHPTTSBRDNextBtn");

  const nextHref = document.body.dataset.nextHref || "../AHPTTBST/AHPTTBST.html";

  const DATA_API = "../AHPTTSbookingdata.php";
  const VALUE_API = "../AHPTTSbookingvalue.php";

  const state = {
    memberID: "",
    memberName: "",
    routes: [],
    dates: [],
    seats: [],
    selectedRoute: null,
    selectedDirectionMode: "in",
    selectedDirectionText: "",
    selectedDate: ""
  };

  function setMessage(text, type = "error") {
    if (!messageEl) return;
    messageEl.textContent = text || "";
    messageEl.classList.toggle("is-success", type === "success");
  }

  function getAuroraState() {
    try {
      return window.AuroraBusState?.getState?.() || null;
    } catch (err) {
      console.error("AHPTTBRD get AuroraBusState failed:", err);
      return null;
    }
  }

  function getMemberFromAuroraState() {
    const st = getAuroraState();

    if (
      !st ||
      !st.auth ||
      st.auth.isLogin !== true ||
      st.auth.type !== "member" ||
      !st.auth.ID
    ) {
      return null;
    }

    return {
      memberID: String(st.auth.ID || "").trim(),
      memberName: String(st.auth.name || "").trim()
    };
  }

  async function goHref(target) {
    const href = String(target || "").trim();
    if (!href) return;

    try {
      if (typeof window.AuroraBusState?.href === "function") {
        await window.AuroraBusState.href(href);
        return;
      }
    } catch (err) {
      console.error("AHPTTBRD href failed:", err);
    }

    location.href = href;
  }

  async function fetchJSON(url, payload) {
    const res = await fetch(url, {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload || {})
    });

    let json = null;

    try {
      json = await res.json();
    } catch {
      throw new Error("伺服器回傳格式錯誤");
    }

    if (!res.ok || json.ok === false) {
      throw new Error(json.message || `資料讀取失敗：${res.status}`);
    }

    return json;
  }

  function compareRouteID(a, b) {
    const pa = String(a || "").trim().match(/^(\d+)([A-Z]*)$/i);
    const pb = String(b || "").trim().match(/^(\d+)([A-Z]*)$/i);

    if (!pa || !pb) return String(a).localeCompare(String(b));

    const na = Number(pa[1]);
    const nb = Number(pb[1]);

    if (na !== nb) return na - nb;

    const sa = (pa[2] || "").toUpperCase();
    const sb = (pb[2] || "").toUpperCase();

    if (!sa && sb) return -1;
    if (sa && !sb) return 1;

    return sa.localeCompare(sb);
  }

  function getRouteStateText(route) {
    const s = String(route?.routestate || "").trim();

    if (s === "driving") return "行駛";
    if (s === "stopped") return "停駛";

    return s || "狀態未設定";
  }

  function getRouteDisabledReason(route) {
    if (String(route?.routestate || "").trim() !== "driving") {
      return "停駛";
    }

    if (route?.hasSeatInBookableRange !== true) {
      return "3～33天內無可訂座位";
    }

    return "";
  }

  function isRouteBookable(route) {
    return route?.canBook === true;
  }

  function getDirectionText(route, mode) {
    const start = String(route?.routestart || "").trim();
    const finish = String(route?.routefinish || "").trim();

    if (mode === "out") return start || "逆行";
    return finish || "順行";
  }

  function getDirectionDisplay(route, mode) {
    const start = String(route?.routestart || "").trim();
    const finish = String(route?.routefinish || "").trim();

    if (mode === "out") {
      return `逆行：${finish || "訖點"} → ${start || "起點"}`;
    }

    return `順行：${start || "起點"} → ${finish || "訖點"}`;
  }

  function hasSeatForDate(routeID, routedirection, date) {
    return state.seats.some((seat) => {
      return String(seat.routeID || "").trim() === String(routeID || "").trim()
        && String(seat.routedirection || "").trim() === String(routedirection || "").trim()
        && String(seat.date || "").trim() === String(date || "").trim()
        && Number(seat.seatremain || 0) > 0;
    });
  }

  function isDateBookableForCurrentRoute(item) {
    if (!state.selectedRoute) return false;
    if (item.canBook !== true) return false;

    return hasSeatForDate(
      state.selectedRoute.routeID,
      state.selectedDirectionText,
      item.date
    );
  }

  function renderDateWaiting() {
    if (dateHintEl) {
      dateHintEl.textContent = "請先選擇要訂購的路線";
    }

    if (dateListEl) {
      dateListEl.innerHTML = `
        <div class="AHPTTSBRD-empty">請先選擇要訂購的路線</div>
      `;
    }
  }

  function renderRoutes() {
    if (!routeListEl) return;

    routeListEl.innerHTML = "";

    const routes = state.routes
      .slice()
      .sort((a, b) => compareRouteID(a.routeID, b.routeID));

    if (!routes.length) {
      routeListEl.innerHTML = `<div class="AHPTTSBRD-empty">目前查無可顯示之國道路線</div>`;
      return;
    }

    routes.forEach((route) => {
      const routeID = String(route.routeID || "").trim();
      const routename = String(route.routename || "").trim();
      const routearea = String(route.routearea || "").trim();
      const routestyle = String(route.routestyle || "").trim();
      const routeStateText = getRouteStateText(route);
      const disabledReason = getRouteDisabledReason(route);
      const bookable = isRouteBookable(route);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "AHPTTSBRD-route-card";
      btn.dataset.routeId = routeID;

      if (!bookable) {
        btn.classList.add("is-disabled");
      }

      if (state.selectedRoute && state.selectedRoute.routeID === routeID) {
        btn.classList.add("is-active");
      }

      btn.innerHTML = `
        <span class="AHPTTSBRD-route-id">${routeID}</span>
        <span class="AHPTTSBRD-route-name">${routename || "未命名路線"}</span>
        <span class="AHPTTSBRD-route-meta">
          ${routearea || "FB"}｜${routestyle || "freeway"}｜${routeStateText}${disabledReason ? `｜${disabledReason}` : ""}
        </span>
      `;

      btn.addEventListener("click", () => {
        if (!bookable) return;

        state.selectedRoute = route;
        state.selectedDirectionMode = "in";
        state.selectedDirectionText = getDirectionText(route, "in");
        state.selectedDate = "";

        if (directionInEl) directionInEl.checked = true;
        if (directionOutEl) directionOutEl.checked = false;

        renderRoutes();
        renderDirections();
        renderDates();
        renderSummary();
        setMessage("");
      });

      routeListEl.appendChild(btn);
    });
  }

  function renderDirections() {
    const route = state.selectedRoute;

    if (!directionSectionEl) return;

    if (!route) {
      directionSectionEl.classList.add("is-hidden");
      return;
    }

    directionSectionEl.classList.remove("is-hidden");

    if (directionInTextEl) {
      directionInTextEl.textContent = getDirectionDisplay(route, "in");
    }

    if (directionOutTextEl) {
      directionOutTextEl.textContent = getDirectionDisplay(route, "out");
    }
  }

  function renderDates() {
    if (!dateListEl) return;

    if (!state.selectedRoute) {
      renderDateWaiting();
      return;
    }

    dateListEl.innerHTML = "";

    if (dateHintEl) {
      dateHintEl.textContent = "僅可選擇臺灣時間今天後第 3 天至第 33 天，且該路線方向仍有座位之日期";
    }

    if (!state.dates.length) {
      dateListEl.innerHTML = `<div class="AHPTTSBRD-empty">目前查無可選日期</div>`;
      return;
    }

    state.dates.forEach((item) => {
      const canPick = isDateBookableForCurrentRoute(item);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "AHPTTSBRD-date-btn";
      btn.dataset.date = item.date;

      if (!canPick) {
        btn.classList.add("is-disabled");
      }

      if (state.selectedDate === item.date) {
        btn.classList.add("is-active");
      }

      btn.innerHTML = `
        <span class="AHPTTSBRD-date-main">${item.month}/${item.day}</span>
        <span class="AHPTTSBRD-date-sub">${item.weekText}｜${item.depdayText}</span>
      `;

      btn.addEventListener("click", () => {
        if (!canPick) return;

        state.selectedDate = item.date;
        renderDates();
        renderSummary();
        setMessage("");
      });

      dateListEl.appendChild(btn);
    });
  }

  function renderSummary() {
    if (!summaryBoxEl) return;

    const route = state.selectedRoute;
    const routeID = route?.routeID || "未選擇";
    const routename = route?.routename || "";
    const direction = route
      ? getDirectionDisplay(route, state.selectedDirectionMode)
      : "未選擇";
    const date = state.selectedDate || "未選擇";

    summaryBoxEl.innerHTML = `
      <div>會員：${state.memberName || state.memberID || "未確認"}</div>
      <div>路線：${routeID}${routename ? ` ${routename}` : ""}</div>
      <div>方向：${direction}</div>
      <div>搭乘日期：${date}</div>
    `;
  }

  function getMissingFields() {
    const missing = [];

    if (!state.memberID) missing.push("會員身分");
    if (!state.selectedRoute) missing.push("路線");
    if (!state.selectedDirectionText) missing.push("方向");
    if (!state.selectedDate) missing.push("搭乘日期");

    return missing;
  }

  function syncDirectionFromRadio() {
    const route = state.selectedRoute;
    if (!route) return;

    const mode = directionOutEl?.checked ? "out" : "in";

    state.selectedDirectionMode = mode;
    state.selectedDirectionText = getDirectionText(route, mode);
    state.selectedDate = "";

    renderDates();
    renderSummary();
    setMessage("");
  }

  async function loadInitialData() {
    const member = getMemberFromAuroraState();

    if (!member) {
      setMessage("請先登入會員後再使用訂票系統");
      await goHref(window.AuroraBusState?.getLoginUrl?.() || "../../login/login.html");
      return;
    }

    state.memberID = member.memberID;
    state.memberName = member.memberName;

    const json = await fetchJSON(DATA_API, {
      action: "initStep2",
      memberID: state.memberID
    });

    const data = json.data || {};

    state.routes = Array.isArray(data.routes) ? data.routes : [];
    state.dates = Array.isArray(data.dates) ? data.dates : [];
    state.seats = Array.isArray(data.seats) ? data.seats : [];

    renderRoutes();
    renderDirections();
    renderDateWaiting();
    renderSummary();

    try {
      window.AHPTTSstate?.setStep?.(2);
      window.AHPTTSstate?.updateBooking?.({
        memberID: state.memberID
      });
    } catch (err) {
      console.warn("AHPTTSstate 尚未完成或不可用：", err);
    }
  }

  async function saveAndGoNext() {
    const missing = getMissingFields();

    if (missing.length) {
      setMessage(`請先完成：${missing.join("、")}`);
      return;
    }

    nextBtn.disabled = true;

    const route = state.selectedRoute;

    const payload = {
      action: "saveStep2",
      memberID: state.memberID,
      routeID: route.routeID,
      routedirection: state.selectedDirectionText,
      directionMode: state.selectedDirectionMode,
      traveldate: state.selectedDate
    };

    try {
      const json = await fetchJSON(VALUE_API, payload);
      const resultData = json.data || {};
      const saved = resultData.saved || resultData;

      try {
        window.AHPTTSstate?.setStep?.(2);
        window.AHPTTSstate?.updateBooking?.({
          memberID: state.memberID,
          routeID: saved.routeID || payload.routeID,
          routedirection: saved.routedirection || payload.routedirection,
          traveldate: saved.traveldate || payload.traveldate
        });
      } catch (err) {
        console.warn("AHPTTSstate 尚未完成或不可用：", err);
      }

      setMessage("路線與日期已暫存，即將前往下一步", "success");
      await goHref(nextHref);
    } catch (err) {
      console.error("AHPTTBRD save failed:", err);
      setMessage(err.message || "第 2 步資料暫存失敗");
      nextBtn.disabled = false;
    }
  }

  if (directionInEl) {
    directionInEl.addEventListener("change", syncDirectionFromRadio);
  }

  if (directionOutEl) {
    directionOutEl.addEventListener("change", syncDirectionFromRadio);
  }

  if (nextBtn) {
    nextBtn.addEventListener("click", saveAndGoNext);
  }

  try {
    await loadInitialData();
  } catch (err) {
    console.error("AHPTTBRD init failed:", err);

    if (routeListEl) {
      routeListEl.innerHTML = `<div class="AHPTTSBRD-empty">路線資料載入失敗</div>`;
    }

    renderDateWaiting();
    setMessage(err.message || "資料載入失敗");
  }
});