/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTBST.js
用途：AHPTTS 第 3 步｜訂票起訖站點與時刻選擇
流程：
1) 讀取 AuroraBusState 會員登入狀態
2) fetch AHPTTSbookingdata.php?action=getStep3Init 取得第 2 步暫存資料與站點
3) 先選上車站點，再選下車站點
4) 起訖站點都選好後，fetch getStep3Schedules 載入可預訂時刻
5) 若該區間剩餘座位為 0，時刻反灰不可點選
6) 按下一步時 fetch AHPTTSbookingvalue.php?action=saveStep3 暫存站點與時刻
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const routeInfoEl = document.getElementById("AHPTTSBSTRouteInfo");
  const startStationEl = document.getElementById("AHPTTSBSTStartStation");
  const finishStationEl = document.getElementById("AHPTTSBSTFinishStation");
  const scheduleHintEl = document.getElementById("AHPTTSBSTScheduleHint");
  const scheduleListEl = document.getElementById("AHPTTSBSTScheduleList");
  const summaryBoxEl = document.getElementById("AHPTTSBSTSummaryBox");
  const messageEl = document.getElementById("AHPTTSBSTMessage");
  const nextBtn = document.getElementById("AHPTTSBSTNextBtn");

  const parentHref = document.body.dataset.parentHref || "../AHPTTBRD/AHPTTBRD.html";
  const nextHref = document.body.dataset.nextHref || "../AHPTTBO/AHPTTBO.html";

  const DATA_API = "../AHPTTSbookingdata.php";
  const VALUE_API = "../AHPTTSbookingvalue.php";

  const state = {
    memberID: "",
    memberName: "",

    routeID: "",
    routeName: "",
    routeStart: "",
    routeFinish: "",
    routedirection: "",
    directionDisplay: "",
    directionMode: "",
    traveldate: "",
    depday: "",

    stops: [],
    farePairs: [],
    schedules: [],

    selectedStartNo: "",
    selectedStartName: "",
    selectedFinishNo: "",
    selectedFinishName: "",
    selectedSchedule: null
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
      console.error("AHPTTBST get AuroraBusState failed:", err);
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
      console.error("AHPTTBST href failed:", err);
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

  function timeText(value) {
    const s = String(value || "").trim();
    if (!s) return "";
    return s.slice(0, 5);
  }

  function normalizeNo(value) {
    const n = Number(value);
    return Number.isFinite(n) ? String(n) : "";
  }

  function getStopNameByNo(no) {
    const key = normalizeNo(no);

    const found = state.stops.find((stop) => {
      return normalizeNo(stop.no ?? stop.value ?? stop.stano) === key;
    });

    return String(found?.name || found?.staname || "").trim();
  }

  function getAllowedFinishNos(startNo) {
    const start = Number(startNo);

    if (!Number.isFinite(start)) return new Set();

    const allow = new Set();

    state.farePairs.forEach((pair) => {
      const s = Number(pair.startNo ?? pair.fromNo ?? pair.start);
      const f = Number(pair.finishNo ?? pair.toNo ?? pair.finish);

      if (Number.isFinite(s) && Number.isFinite(f) && s === start) {
        allow.add(String(f));
      }
    });

    return allow;
  }

  function renderRouteInfo() {
    if (!routeInfoEl) return;

    routeInfoEl.innerHTML = `
      <div>會員：${state.memberName || state.memberID || "未確認"}</div>
      <div>路線：${state.routeID}${state.routeName ? ` ${state.routeName}` : ""}</div>
      <div>方向：${state.directionDisplay || state.routedirection || "未確認"}</div>
      <div>搭乘日期：${state.traveldate || "未確認"}</div>
    `;
  }

  function renderStartStations() {
    if (!startStationEl) return;

    startStationEl.innerHTML = `<option value="">請選擇上車站點</option>`;

    if (!state.stops.length) {
      startStationEl.innerHTML = `<option value="">目前查無可選站點</option>`;
      startStationEl.disabled = true;
      return;
    }

    const startSet = new Set();

    state.farePairs.forEach((pair) => {
      const s = normalizeNo(pair.startNo ?? pair.fromNo ?? pair.start);
      if (s) startSet.add(s);
    });

    state.stops.forEach((stop) => {
      const no = normalizeNo(stop.no ?? stop.value ?? stop.stano);
      const name = String(stop.name || stop.staname || "").trim();

      if (!no || !name) return;
      if (!startSet.has(no)) return;

      const opt = document.createElement("option");
      opt.value = no;
      opt.textContent = name;
      startStationEl.appendChild(opt);
    });

    startStationEl.disabled = false;
  }

  function renderFinishStations() {
    if (!finishStationEl) return;

    const startNo = normalizeNo(state.selectedStartNo);

    finishStationEl.innerHTML = `<option value="">請選擇下車站點</option>`;
    finishStationEl.disabled = true;

    if (!startNo) {
      finishStationEl.innerHTML = `<option value="">請先選擇上車站點</option>`;
      return;
    }

    const allowFinishNos = getAllowedFinishNos(startNo);

    if (!allowFinishNos.size) {
      finishStationEl.innerHTML = `<option value="">此站點目前無可選下車站</option>`;
      return;
    }

    state.stops.forEach((stop) => {
      const no = normalizeNo(stop.no ?? stop.value ?? stop.stano);
      const name = String(stop.name || stop.staname || "").trim();

      if (!no || !name) return;
      if (!allowFinishNos.has(no)) return;

      const opt = document.createElement("option");
      opt.value = no;
      opt.textContent = name;
      finishStationEl.appendChild(opt);
    });

    finishStationEl.disabled = false;
  }

  function renderScheduleWaiting(text = "請先選擇上車站點與下車站點") {
    if (scheduleHintEl) {
      scheduleHintEl.textContent = text;
    }

    if (scheduleListEl) {
      scheduleListEl.innerHTML = `
        <div class="AHPTTSBST-empty">${text}</div>
      `;
    }
  }

  function renderSchedules() {
    if (!scheduleListEl) return;

    scheduleListEl.innerHTML = "";

    if (scheduleHintEl) {
      scheduleHintEl.textContent = "請選擇仍有區間座位之可預訂時刻，灰色時刻不可點選";
    }

    if (!state.schedules.length) {
      scheduleListEl.innerHTML = `<div class="AHPTTSBST-empty">目前查無可預訂時刻</div>`;
      return;
    }

    state.schedules.forEach((schedule) => {
      const scheduleText = String(schedule.schedule || "").trim();
      const remain = Number(schedule.segmentRemain ?? schedule.seatremain ?? 0);
      const used = Number(schedule.segmentUsed ?? schedule.seatordered ?? 0);
      const limit = Number(schedule.seatlimit ?? 0);
      const canBook = schedule.canBook === true && remain > 0;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "AHPTTSBST-schedule-card";
      btn.dataset.schedule = scheduleText;

      if (!canBook) {
        btn.classList.add("is-disabled");
      }

      if (
        state.selectedSchedule &&
        String(state.selectedSchedule.schedule || "").trim() === scheduleText
      ) {
        btn.classList.add("is-active");
      }

      btn.innerHTML = `
        <span class="AHPTTSBST-schedule-time">${timeText(scheduleText)}</span>
        <span class="AHPTTSBST-schedule-meta">
          區間剩餘：${Number.isFinite(remain) ? remain : 0} 位<br>
          已占用：${Number.isFinite(used) ? used : 0} / ${Number.isFinite(limit) ? limit : 0}
        </span>
      `;

      btn.addEventListener("click", () => {
        if (!canBook) return;

        state.selectedSchedule = schedule;

        renderSchedules();
        renderSummary();
        setMessage("");
      });

      scheduleListEl.appendChild(btn);
    });
  }

  function renderSummary() {
    if (!summaryBoxEl) return;

    const scheduleText = state.selectedSchedule
      ? timeText(state.selectedSchedule.schedule)
      : "未選擇";

    summaryBoxEl.innerHTML = `
      <div>會員：${state.memberName || state.memberID || "未確認"}</div>
      <div>路線：${state.routeID}${state.routeName ? ` ${state.routeName}` : ""}</div>
      <div>方向：${state.directionDisplay || state.routedirection || "未選擇"}</div>
      <div>搭乘日期：${state.traveldate || "未選擇"}</div>
      <div>上車站點：${state.selectedStartName || "未選擇"}</div>
      <div>下車站點：${state.selectedFinishName || "未選擇"}</div>
      <div>時刻：${scheduleText}</div>
    `;
  }

  function resetScheduleState() {
    state.schedules = [];
    state.selectedSchedule = null;
  }

  async function loadSchedules() {
    const startNo = normalizeNo(state.selectedStartNo);
    const finishNo = normalizeNo(state.selectedFinishNo);

    resetScheduleState();

    if (!startNo || !finishNo) {
      renderScheduleWaiting();
      renderSummary();
      return;
    }

    if (scheduleHintEl) {
      scheduleHintEl.textContent = "可預訂時刻載入中...";
    }

    if (scheduleListEl) {
      scheduleListEl.innerHTML = `<div class="AHPTTSBST-loading">可預訂時刻載入中...</div>`;
    }

    const json = await fetchJSON(DATA_API, {
      action: "getStep3Schedules",
      memberID: state.memberID,
      startNo: Number(startNo),
      finishNo: Number(finishNo)
    });

    const data = json.data || {};

    state.schedules = Array.isArray(data.schedules) ? data.schedules : [];

    renderSchedules();
    renderSummary();
  }

  function getMissingFields() {
    const missing = [];

    if (!state.memberID) missing.push("會員身分");
    if (!state.routeID) missing.push("路線資料");
    if (!state.routedirection) missing.push("方向");
    if (!state.traveldate) missing.push("搭乘日期");
    if (!state.selectedStartNo) missing.push("上車站點");
    if (!state.selectedFinishNo) missing.push("下車站點");
    if (!state.selectedSchedule) missing.push("時刻");

    return missing;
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
      action: "getStep3Init",
      memberID: state.memberID
    });

    const data = json.data || {};
    const current = data.current || data.value || {};

    state.memberName = String(current.memberName || data.memberName || state.memberName || "").trim();
    state.routeID = String(current.routeID || data.routeID || "").trim();
    state.routeName = String(current.routeName || data.routeName || "").trim();
    state.routeStart = String(current.routeStart || data.routeStart || "").trim();
    state.routeFinish = String(current.routeFinish || data.routeFinish || "").trim();
    state.routedirection = String(current.routedirection || data.routedirection || "").trim();
    state.directionMode = String(current.directionMode || data.directionMode || "").trim();
    state.directionDisplay = String(current.directionDisplay || data.directionDisplay || "").trim();
    state.traveldate = String(current.traveldate || data.traveldate || "").trim();
    state.depday = String(current.depday || data.depday || "").trim();

    if (!state.directionDisplay) {
      if (state.directionMode === "out") {
        state.directionDisplay = `逆行（${state.routeFinish || "訖點"} → ${state.routeStart || "起點"}）`;
      } else {
        state.directionDisplay = `順行（${state.routeStart || "起點"} → ${state.routeFinish || "訖點"}）`;
      }
    }

    state.stops = Array.isArray(data.stops) ? data.stops : [];
    state.farePairs = Array.isArray(data.farePairs)
      ? data.farePairs
      : (Array.isArray(data.sellablePairs) ? data.sellablePairs : []);

    if (!state.routeID || !state.routedirection || !state.traveldate) {
      setMessage("尚未完成第 2 步資料，請返回上一頁重新選擇");
      await goHref(parentHref);
      return;
    }

    renderRouteInfo();
    renderStartStations();
    renderFinishStations();
    renderScheduleWaiting();
    renderSummary();

    try {
      window.AHPTTSstate?.setStep?.(3);
      window.AHPTTSstate?.updateBooking?.({
        memberID: state.memberID,
        routeID: state.routeID,
        routedirection: state.routedirection,
        directionDisplay: state.directionDisplay,
        traveldate: state.traveldate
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

    const payload = {
      action: "saveStep3",
      memberID: state.memberID,
      startNo: Number(state.selectedStartNo),
      finishNo: Number(state.selectedFinishNo),
      routestain: state.selectedStartName,
      routestafinish: state.selectedFinishName,
      schedule: state.selectedSchedule.schedule
    };

    try {
      const json = await fetchJSON(VALUE_API, payload);
      const resultData = json.data || {};
      const saved = resultData.saved || resultData;

      try {
        window.AHPTTSstate?.setStep?.(3);
        window.AHPTTSstate?.updateBooking?.({
          memberID: state.memberID,
          routeID: state.routeID,
          routedirection: state.routedirection,
          directionDisplay: state.directionDisplay,
          traveldate: state.traveldate,
          routestain: saved.routestain || payload.routestain,
          routestafinish: saved.routestafinish || payload.routestafinish,
          schedule: saved.schedule || payload.schedule
        });
      } catch (err) {
        console.warn("AHPTTSstate 尚未完成或不可用：", err);
      }

      setMessage("起訖站點與時刻已暫存，即將前往下一步", "success");
      await goHref(nextHref);
    } catch (err) {
      console.error("AHPTTBST save failed:", err);
      setMessage(err.message || "第 3 步資料暫存失敗");
      nextBtn.disabled = false;
    }
  }

  if (startStationEl) {
    startStationEl.addEventListener("change", async () => {
      state.selectedStartNo = normalizeNo(startStationEl.value);
      state.selectedStartName = getStopNameByNo(state.selectedStartNo);

      state.selectedFinishNo = "";
      state.selectedFinishName = "";

      renderFinishStations();
      resetScheduleState();
      renderScheduleWaiting();
      renderSummary();
      setMessage("");
    });
  }

  if (finishStationEl) {
    finishStationEl.addEventListener("change", async () => {
      state.selectedFinishNo = normalizeNo(finishStationEl.value);
      state.selectedFinishName = getStopNameByNo(state.selectedFinishNo);

      setMessage("");

      try {
        await loadSchedules();
      } catch (err) {
        console.error("AHPTTBST load schedules failed:", err);
        renderScheduleWaiting("可預訂時刻載入失敗");
        setMessage(err.message || "可預訂時刻載入失敗");
      }
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener("click", saveAndGoNext);
  }

  try {
    await loadInitialData();
  } catch (err) {
    console.error("AHPTTBST init failed:", err);

    if (routeInfoEl) {
      routeInfoEl.innerHTML = `<div>第三步資料載入失敗</div>`;
    }

    if (startStationEl) {
      startStationEl.innerHTML = `<option value="">站點資料載入失敗</option>`;
      startStationEl.disabled = true;
    }

    if (finishStationEl) {
      finishStationEl.innerHTML = `<option value="">站點資料載入失敗</option>`;
      finishStationEl.disabled = true;
    }

    renderScheduleWaiting("請先返回上一頁確認路線與日期");
    setMessage(err.message || "第三步資料載入失敗");
  }
});