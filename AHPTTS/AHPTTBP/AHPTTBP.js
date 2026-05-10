/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTBP.js
用途：AHPTTS 第 6 步｜付款驗證
流程：
1) 讀取 URL orderID / paymentID
2) fetch AHPTTBP.php?action=initPayment 載入訂單與付款資料，並取得付款 token
3) 顯示訂單、付款資料與驗證碼
4) 使用者輸入信用卡號與 token
5) fetch AHPTTBP.php?action=submitPayment 驗證付款
6) 成功後導向付款結果頁
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const summaryBoxEl = document.getElementById("AHPTTSBPSummaryBox");
  const tokenDisplayEl = document.getElementById("AHPTTSBPTokenDisplay");
  const tokenHintEl = document.getElementById("AHPTTSBPTokenHint");
  const cardInputEl = document.getElementById("AHPTTSBPCardNumber");
  const tokenInputEl = document.getElementById("AHPTTSBPTokenInput");
  const messageEl = document.getElementById("AHPTTSBPMessage");
  const submitBtn = document.getElementById("AHPTTSBPSubmitBtn");

  const parentHref = document.body.dataset.parentHref || "../AHPTTBC/AHPTTBC.html";
  const nextHref = document.body.dataset.nextHref || "../AHPTTBPresult/AHPTTBPresult.html";

  const PAYMENT_API = "AHPTTBP.php";

  const state = {
    memberID: "",
    memberName: "",
    orderID: "",
    paymentID: "",
    payment: null,
    token: ""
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
      console.error("AHPTTBP get AuroraBusState failed:", err);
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

  function getUrlParam(name) {
    return new URL(window.location.href).searchParams.get(name) || "";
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
      console.error("AHPTTBP href failed:", err);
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

  function onlyDigits(value) {
    return String(value || "").replace(/\D/g, "");
  }

  function formatCardInput(value) {
    const digits = onlyDigits(value).slice(0, 16);
    return digits.replace(/(.{4})/g, "$1 ").trim();
  }

  function renderSummary() {
    if (!summaryBoxEl) return;

    const p = state.payment || {};
    const full = Number(p.fullticketvalue || 0);
    const half = Number(p.halfticketvalue || 0);
    const total = full + half;

    summaryBoxEl.innerHTML = `
      <div>訂單編號：${p.orderID || state.orderID || "未確認"}</div>
      <div>付款編號：${p.paymentID || state.paymentID || "未確認"}</div>
      <hr>
      <div>路線：${p.routeID || "未確認"}${p.routename ? ` ${p.routename}` : ""}</div>
      <div>方向：${p.routedirection || "未確認"}</div>
      <div>搭乘日期：${p.traveldate || "未確認"}</div>
      <div>時刻：${timeText(p.schedule) || "未確認"}</div>
      <div>起訖站點：${p.routestain || "未確認"} → ${p.routestafinish || "未確認"}</div>
      <hr>
      <div>全票：${full} 張</div>
      <div>半票：${half} 張</div>
      <div>總票數：${total} 張</div>
      <div>總金額：<span class="AHPTTSBP-money">${p.orderprice || 0}</span> 元</div>
      <div>付款狀態：${p.paystate || "notpaying"}</div>
    `;
  }

  function renderToken(data) {
    state.token = String(data.token || "").trim();

    if (tokenDisplayEl) {
      tokenDisplayEl.textContent = state.token || "驗證碼產生失敗";
    }

    if (tokenHintEl) {
      tokenHintEl.textContent = data.expiredtime
        ? `請輸入上方驗證碼，驗證碼有效至 ${data.expiredtime}。`
        : "請輸入上方驗證碼，驗證碼有效時間為 5 分鐘。";
    }
  }

  async function loadPayment() {
    const member = getMemberFromAuroraState();

    if (!member) {
      setMessage("請先登入會員後再使用付款系統");
      await goHref(window.AuroraBusState?.getLoginUrl?.() || "../../login/login.html");
      return;
    }

    state.memberID = member.memberID;
    state.memberName = member.memberName;
    state.orderID = getUrlParam("orderID");
    state.paymentID = getUrlParam("paymentID");

    if (!state.orderID || !state.paymentID) {
      setMessage("缺少訂單編號或付款編號，請返回訂單確認頁");
      await goHref(parentHref);
      return;
    }

    const json = await fetchJSON(PAYMENT_API, {
      action: "initPayment",
      memberID: state.memberID,
      orderID: state.orderID,
      paymentID: state.paymentID
    });

    const data = json.data || {};

    state.payment = data.payment || null;

    renderSummary();
    renderToken(data);

    try {
      window.AHPTTSstate?.setStep?.(6);
      window.AHPTTSstate?.updateBooking?.({
        memberID: state.memberID,
        orderID: state.orderID,
        paymentID: state.paymentID
      });
    } catch (err) {
      console.warn("AHPTTSstate 尚未完成或不可用：", err);
    }
  }

  function validateBeforeSubmit() {
    const cardNumber = onlyDigits(cardInputEl?.value || "");
    const token = String(tokenInputEl?.value || "").trim();

    if (!cardNumber) {
      return "請輸入信用卡號";
    }

    if (cardNumber.length !== 16) {
      return "信用卡號需為 16 碼";
    }

    if (!token) {
      return "需要輸入付款驗證碼";
    }

    return "";
  }

  async function submitPayment() {
    const message = validateBeforeSubmit();

    if (message) {
      setMessage(message);
      return;
    }

    submitBtn.disabled = true;
    setMessage("付款驗證中，請稍候...", "success");

    const cardNumber = onlyDigits(cardInputEl.value);
    const token = String(tokenInputEl.value || "").trim();

    try {
      const json = await fetchJSON(PAYMENT_API, {
        action: "submitPayment",
        memberID: state.memberID,
        orderID: state.orderID,
        paymentID: state.paymentID,
        cardNumber,
        token
      });

      const data = json.data || {};

      setMessage("付款成功，即將前往付款結果頁", "success");

      const url = new URL(nextHref, window.location.href);
      url.searchParams.set("orderID", data.orderID || state.orderID);
      url.searchParams.set("paymentID", data.paymentID || state.paymentID);
      url.searchParams.set("result", data.paystate || "success");

      await goHref(url.toString());
    } catch (err) {
      console.error("AHPTTBP submit failed:", err);
      setMessage(err.message || "付款失敗");
      submitBtn.disabled = false;
    }
  }

  if (cardInputEl) {
    cardInputEl.addEventListener("input", () => {
      cardInputEl.value = formatCardInput(cardInputEl.value);
    });
  }

  if (submitBtn) {
    submitBtn.addEventListener("click", submitPayment);
  }

  try {
    await loadPayment();
  } catch (err) {
    console.error("AHPTTBP init failed:", err);
    setMessage(err.message || "付款資料載入失敗");

    if (summaryBoxEl) {
      summaryBoxEl.innerHTML = "付款資料載入失敗，請返回上一頁重新確認。";
    }

    if (tokenDisplayEl) {
      tokenDisplayEl.textContent = "無法產生驗證碼";
    }
  }
});