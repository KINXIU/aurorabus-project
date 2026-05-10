/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTBO.js
用途：AHPTTS 第 4 步｜訂票票種與票數選擇
流程：
1) 讀取 AuroraBusState 會員登入狀態
2) fetch AHPTTSbookingdata.php?action=getStep4Init 取得第 2～3 步暫存資料與票價
3) 顯示全票與半票價格
4) 選擇全票、半票票數
5) 全票 + 半票總數至少 1 張，最多 6 張
6) 按下一步時 fetch AHPTTSbookingvalue.php?action=saveStep4 暫存票數與總金額
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const fullFareEl = document.getElementById("AHPTTSBOFullFare");
  const halfFareEl = document.getElementById("AHPTTSBOHalfFare");

  const fullMinusBtn = document.getElementById("AHPTTSBOFullMinus");
  const fullPlusBtn = document.getElementById("AHPTTSBOFullPlus");
  const halfMinusBtn = document.getElementById("AHPTTSBOHalfMinus");
  const halfPlusBtn = document.getElementById("AHPTTSBOHalfPlus");

  const fullCountEl = document.getElementById("AHPTTSBOFullCount");
  const halfCountEl = document.getElementById("AHPTTSBOHalfCount");

  const summaryBoxEl = document.getElementById("AHPTTSBOSummaryBox");
  const messageEl = document.getElementById("AHPTTSBOMessage");
  const nextBtn = document.getElementById("AHPTTSBONextBtn");

  const parentHref = document.body.dataset.parentHref || "../AHPTTBST/AHPTTBST.html";
  const nextHref = document.body.dataset.nextHref || "../AHPTTBC/AHPTTBC.html";

  const DATA_API = "../AHPTTSbookingdata.php";
  const VALUE_API = "../AHPTTSbookingvalue.php";

  const MAX_TICKET_COUNT = 6;

  const state = {
    memberID: "",
    memberName: "",

    routeID: "",
    routeName: "",
    routedirection: "",
    directionDisplay: "",
    traveldate: "",
    routestain: "",
    routestafinish: "",
    schedule: "",

    fullFare: 0,
    halfFare: 0,

    fullCount: 0,
    halfCount: 0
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
      console.error("AHPTTBO get AuroraBusState failed:", err);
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
      console.error("AHPTTBO href failed:", err);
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

  function getTotalCount() {
    return state.fullCount + state.halfCount;
  }

  function getFullTotal() {
    return state.fullFare * state.fullCount;
  }

  function getHalfTotal() {
    return state.halfFare * state.halfCount;
  }

  function getTotalAmount() {
    return getFullTotal() + getHalfTotal();
  }

  function updateCounterButtons() {
    const total = getTotalCount();

    if (fullMinusBtn) fullMinusBtn.disabled = state.fullCount <= 0;
    if (halfMinusBtn) halfMinusBtn.disabled = state.halfCount <= 0;

    if (fullPlusBtn) fullPlusBtn.disabled = total >= MAX_TICKET_COUNT;
    if (halfPlusBtn) halfPlusBtn.disabled = total >= MAX_TICKET_COUNT;
  }

  function renderFare() {
    if (fullFareEl) {
      fullFareEl.textContent = `每張 ${state.fullFare} 元`;
    }

    if (halfFareEl) {
      halfFareEl.textContent = `每張 ${state.halfFare} 元`;
    }
  }

  function renderCount() {
    if (fullCountEl) fullCountEl.textContent = String(state.fullCount);
    if (halfCountEl) halfCountEl.textContent = String(state.halfCount);
    updateCounterButtons();
  }

  function renderSummary() {
    if (!summaryBoxEl) return;

    summaryBoxEl.innerHTML = `
      <div>會員：${state.memberName || state.memberID || "未確認"}</div>
      <div>路線：${state.routeID}${state.routeName ? ` ${state.routeName}` : ""}</div>
      <div>方向：${state.directionDisplay || state.routedirection || "未選擇"}</div>
      <div>搭乘日期：${state.traveldate || "未選擇"}</div>
      <div>起訖站點：${state.routestain || "未選擇"} → ${state.routestafinish || "未選擇"}</div>
      <div>時刻：${timeText(state.schedule) || "未選擇"}</div>
      <hr>
      <div>全票：${state.fullCount} 張 × ${state.fullFare} 元 = ${getFullTotal()} 元</div>
      <div>半票：${state.halfCount} 張 × ${state.halfFare} 元 = ${getHalfTotal()} 元</div>
      <div>總票數：${getTotalCount()} 張</div>
      <div>總金額：${getTotalAmount()} 元</div>
    `;
  }

  function renderAll() {
    renderFare();
    renderCount();
    renderSummary();
  }

  function changeTicket(type, delta) {
    const total = getTotalCount();

    if (delta > 0 && total >= MAX_TICKET_COUNT) {
      setMessage("全票與半票合計最多只能選擇 6 張");
      return;
    }

    if (type === "full") {
      state.fullCount = Math.max(0, state.fullCount + delta);
    }

    if (type === "half") {
      state.halfCount = Math.max(0, state.halfCount + delta);
    }

    setMessage("");
    renderAll();
  }

  function getMissingFields() {
    const missing = [];

    if (!state.memberID) missing.push("會員身分");
    if (!state.routeID) missing.push("路線資料");
    if (!state.routedirection) missing.push("方向");
    if (!state.traveldate) missing.push("搭乘日期");
    if (!state.routestain) missing.push("上車站點");
    if (!state.routestafinish) missing.push("下車站點");
    if (!state.schedule) missing.push("時刻");
    if (!state.fullFare || state.fullFare <= 0) missing.push("全票票價");
    if (getTotalCount() < 1) missing.push("至少一張票");
    if (getTotalCount() > MAX_TICKET_COUNT) missing.push("票數不可超過六張");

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
      action: "getStep4Init",
      memberID: state.memberID
    });

    const data = json.data || {};
    const current = data.current || data.value || {};

    state.memberName = String(current.memberName || data.memberName || state.memberName || "").trim();
    state.routeID = String(current.routeID || data.routeID || "").trim();
    state.routeName = String(current.routeName || data.routeName || "").trim();
    state.routedirection = String(current.routedirection || data.routedirection || "").trim();
    state.directionDisplay = String(current.directionDisplay || data.directionDisplay || state.routedirection || "").trim();
    state.traveldate = String(current.traveldate || data.traveldate || "").trim();
    state.routestain = String(current.routestain || data.routestain || "").trim();
    state.routestafinish = String(current.routestafinish || data.routestafinish || "").trim();
    state.schedule = String(current.schedule || data.schedule || "").trim();

    state.fullFare = Number(data.fullFare ?? current.fullFare ?? 0);
    state.halfFare = Number(data.halfFare ?? current.halfFare ?? Math.ceil(state.fullFare * 0.5));

    if (
      !state.routeID ||
      !state.routedirection ||
      !state.traveldate ||
      !state.routestain ||
      !state.routestafinish ||
      !state.schedule
    ) {
      setMessage("尚未完成第 3 步資料，請返回上一頁重新選擇");
      await goHref(parentHref);
      return;
    }

    renderAll();

    try {
      window.AHPTTSstate?.setStep?.(4);
      window.AHPTTSstate?.updateBooking?.({
        memberID: state.memberID,
        routeID: state.routeID,
        routedirection: state.routedirection,
        directionDisplay: state.directionDisplay,
        traveldate: state.traveldate,
        routestain: state.routestain,
        routestafinish: state.routestafinish,
        schedule: state.schedule,
        fullFare: state.fullFare,
        halfFare: state.halfFare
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
      action: "saveStep4",
      memberID: state.memberID,
      fullticketvalue: state.fullCount,
      halfticketvalue: state.halfCount,
      fullticketfare: state.fullFare,
      halfticketfare: state.halfFare,
      tickettotalvalue: getTotalCount(),
      orderprice: getTotalAmount()
    };

    try {
      const json = await fetchJSON(VALUE_API, payload);
      const resultData = json.data || {};
      const saved = resultData.saved || resultData;

      try {
        window.AHPTTSstate?.setStep?.(4);
        window.AHPTTSstate?.updateBooking?.({
          memberID: state.memberID,
          fullticketvalue: saved.fullticketvalue ?? payload.fullticketvalue,
          halfticketvalue: saved.halfticketvalue ?? payload.halfticketvalue,
          tickettotalvalue: saved.tickettotalvalue ?? payload.tickettotalvalue,
          tickettotalprice: saved.tickettotalprice ?? payload.tickettotalprice
        });
      } catch (err) {
        console.warn("AHPTTSstate 尚未完成或不可用：", err);
      }

      setMessage("票種票數已暫存，即將前往確認訂單", "success");
      await goHref(nextHref);
    } catch (err) {
      console.error("AHPTTBO save failed:", err);
      setMessage(err.message || "第 4 步資料暫存失敗");
      nextBtn.disabled = false;
    }
  }

  if (fullMinusBtn) {
    fullMinusBtn.addEventListener("click", () => changeTicket("full", -1));
  }

  if (fullPlusBtn) {
    fullPlusBtn.addEventListener("click", () => changeTicket("full", 1));
  }

  if (halfMinusBtn) {
    halfMinusBtn.addEventListener("click", () => changeTicket("half", -1));
  }

  if (halfPlusBtn) {
    halfPlusBtn.addEventListener("click", () => changeTicket("half", 1));
  }

  if (nextBtn) {
    nextBtn.addEventListener("click", saveAndGoNext);
  }

  try {
    await loadInitialData();
  } catch (err) {
    console.error("AHPTTBO init failed:", err);
    setMessage(err.message || "第四步資料載入失敗");
    if (summaryBoxEl) {
      summaryBoxEl.innerHTML = "第四步資料載入失敗，請返回上一頁重新選擇。";
    }
  }
});