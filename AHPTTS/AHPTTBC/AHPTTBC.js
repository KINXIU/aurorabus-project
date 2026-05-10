/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTBC.js
用途：AHPTTS 第 5 步｜訂單確認與正式送出
流程：
1) 讀取 AuroraBusState 會員登入狀態
2) fetch AHPTTSbookingvalue.php?action=getCurrent 讀取第 2～4 步暫存資料
3) 顯示完整訂單確認資料
4) 按下確認後 fetch AHPTTBC.php?action=submitOrder
5) 建立訂單與付款資料
6) 導向第 6 步付款頁
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const summaryBoxEl = document.getElementById("AHPTTSBCSummaryBox");
  const messageEl = document.getElementById("AHPTTSBCMessage");
  const submitBtn = document.getElementById("AHPTTSBCSubmitBtn");

  const parentHref = document.body.dataset.parentHref || "../AHPTTBO/AHPTTBO.html";
  const nextHref = document.body.dataset.nextHref || "../AHPTTBP/AHPTTBP.html";

  const VALUE_API = "../AHPTTSbookingvalue.php";
  const SUBMIT_API = "AHPTTBC.php";

  const state = {
    memberID: "",
    memberName: "",
    value: null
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
      console.error("AHPTTBC get AuroraBusState failed:", err);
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
      console.error("AHPTTBC href failed:", err);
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

  function getFlow(value) {
    return value && typeof value._flow === "object" && value._flow !== null
      ? value._flow
      : {};
  }

  function validateValue(value) {
    const missing = [];

    if (!value) missing.push("暫存資料");
    if (!value?.memberID) missing.push("會員編號");
    if (!value?.traveldate) missing.push("搭乘日期");
    if (!value?.schedule) missing.push("時刻");
    if (!value?.routeID) missing.push("路線");
    if (!value?.routedirection) missing.push("方向");
    if (!value?.routestain) missing.push("上車站點");
    if (!value?.routestafinish) missing.push("下車站點");

    const full = Number(value?.fullticketvalue ?? 0);
    const half = Number(value?.halfticketvalue ?? 0);
    const total = full + half;
    const price = Number(value?.orderprice ?? 0);

    if (total < 1) missing.push("票數");
    if (total > 6) missing.push("票數不可超過六張");
    if (price <= 0) missing.push("訂單金額");

    return missing;
  }

  function renderSummary() {
    if (!summaryBoxEl) return;

    const value = state.value || {};
    const flow = getFlow(value);

    const full = Number(value.fullticketvalue ?? 0);
    const half = Number(value.halfticketvalue ?? 0);
    const total = full + half;
    const price = Number(value.orderprice ?? 0);

    const directionDisplay =
      flow.directionDisplay ||
      value.directionDisplay ||
      value.routedirection ||
      "未確認";

    summaryBoxEl.innerHTML = `
      <div>會員：${flow.memberName || state.memberName || value.memberID || "未確認"}</div>
      <div>路線：${value.routeID || "未確認"}${flow.routeName ? ` ${flow.routeName}` : ""}</div>
      <div>方向：${directionDisplay}</div>
      <div>搭乘日期：${value.traveldate || "未確認"}</div>
      <div>起訖站點：${value.routestain || "未確認"} → ${value.routestafinish || "未確認"}</div>
      <div>時刻：${timeText(value.schedule) || "未確認"}</div>
      <hr>
      <div>全票：${full} 張</div>
      <div>半票：${half} 張</div>
      <div>總票數：${total} 張</div>
      <div>訂單金額：<span class="AHPTTSBC-money">${price}</span> 元</div>
    `;
  }

  async function loadCurrentValue() {
    const member = getMemberFromAuroraState();

    if (!member) {
      setMessage("請先登入會員後再使用訂票系統");
      await goHref(window.AuroraBusState?.getLoginUrl?.() || "../../login/login.html");
      return;
    }

    state.memberID = member.memberID;
    state.memberName = member.memberName;

    const json = await fetchJSON(VALUE_API, {
      action: "getCurrent",
      memberID: state.memberID
    });

    const value = json.data?.value || {};
    state.value = value;

    const missing = validateValue(value);

    if (missing.length) {
      setMessage(`尚未完成前一步資料：${missing.join("、")}`);
      await goHref(parentHref);
      return;
    }

    renderSummary();

    try {
      window.AHPTTSstate?.setStep?.(5);
      window.AHPTTSstate?.updateBooking?.({
        memberID: state.memberID,
        routeID: value.routeID,
        routedirection: value.routedirection,
        traveldate: value.traveldate,
        schedule: value.schedule,
        routestain: value.routestain,
        routestafinish: value.routestafinish,
        fullticketvalue: value.fullticketvalue,
        halfticketvalue: value.halfticketvalue,
        orderprice: value.orderprice
      });
    } catch (err) {
      console.warn("AHPTTSstate 尚未完成或不可用：", err);
    }
  }

  async function submitOrder() {
    if (!state.value) {
      setMessage("訂單資料尚未載入");
      return;
    }

    const missing = validateValue(state.value);
    if (missing.length) {
      setMessage(`尚未完成：${missing.join("、")}`);
      return;
    }

    submitBtn.disabled = true;
    setMessage("訂單建立中，請稍候...", "success");

    try {
      const json = await fetchJSON(SUBMIT_API, {
        action: "submitOrder",
        memberID: state.memberID
      });

      const data = json.data || {};
      const orderID = String(data.orderID || "").trim();
      const paymentID = String(data.paymentID || "").trim();

      try {
        window.AHPTTSstate?.setStep?.(5);
        window.AHPTTSstate?.updateBooking?.({
          orderID,
          paymentID
        });
      } catch (err) {
        console.warn("AHPTTSstate 尚未完成或不可用：", err);
      }

      setMessage("訂單已建立，即將前往付款", "success");

      const url = new URL(nextHref, window.location.href);
      if (orderID) url.searchParams.set("orderID", orderID);
      if (paymentID) url.searchParams.set("paymentID", paymentID);

      await goHref(url.toString());
    } catch (err) {
      console.error("AHPTTBC submit failed:", err);
      setMessage(err.message || "訂單建立失敗");
      submitBtn.disabled = false;
    }
  }

  if (submitBtn) {
    submitBtn.addEventListener("click", submitOrder);
  }

  try {
    await loadCurrentValue();
  } catch (err) {
    console.error("AHPTTBC init failed:", err);
    setMessage(err.message || "訂單確認資料載入失敗");

    if (summaryBoxEl) {
      summaryBoxEl.innerHTML = "訂單確認資料載入失敗，請返回上一頁重新確認。";
    }
  }
});