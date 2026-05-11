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
6) 付款送出後只顯示「正在支付中」，結果交由第 7 步付款結果頁顯示
7) 第 6 → 第 7 使用 AHPTTSstate.replace，不保留第 6 步瀏覽器歷史紀錄
8) 付款未完成時離開第 6 步，需提示使用者，且確認離開後用 replace，避免回到第 6 步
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

  const parentHref = document.body.dataset.parentHref || "../AHPTTS.html";
  const nextHref = document.body.dataset.nextHref || "../AHPTTBPresult/AHPTTBPresult.html";

  /*
    第 6 步離開後重新付款入口：
    AHPTTBP 位於 AHPTTS/AHPTTBP/
    AHPTTBI 位於 AHPTTBI/
  */
  const paymentReentryHref = "../../AHPTTBI/AHPTTBI.html";

  const PAYMENT_API = "AHPTTBP.php";

  const LEAVE_MESSAGE =
    "當前未完成訂單付款。\n\n跳離此付款畫面將需要自國道客運訂票查詢中點選訂單重新付款。\n\n確定要離開嗎？";

  const state = {
    memberID: "",
    memberName: "",
    orderID: "",
    paymentID: "",
    payment: null,
    token: "",

    /*
      guardActive：
      - true：付款頁資料已載入，付款尚未送出完成
      - false：資料載入失敗 / 正在送出付款 / 已進入第 7 步
    */
    guardActive: false,
    submitting: false,
    confirmedLeaving: false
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

  function isPaymentUnfinished() {
    if (!state.guardActive) return false;
    if (state.submitting) return false;
    if (state.confirmedLeaving) return false;

    const paystate = String(state.payment?.paystate || "").toLowerCase();

    return paystate !== "success";
  }

  function markSafeLeaving() {
    state.guardActive = false;
    state.confirmedLeaving = true;

    try {
      window.AHPTTSstate?.setInternalNavigation?.(true, 8000);
    } catch {}
  }

  async function goHref(target) {
    const href = String(target || "").trim();
    if (!href) return;

    try {
      if (typeof window.AHPTTSstate?.href === "function") {
        await window.AHPTTSstate.href(href);
        return;
      }

      if (typeof window.AuroraBusState?.href === "function") {
        await window.AuroraBusState.href(href);
        return;
      }
    } catch (err) {
      console.error("AHPTTBP href failed:", err);
    }

    location.href = href;
  }

  async function goReplace(target) {
    const href = String(target || "").trim();
    if (!href) return;

    markSafeLeaving();

    try {
      if (typeof window.AHPTTSstate?.replace === "function") {
        await window.AHPTTSstate.replace(href);
        return;
      }

      if (typeof window.AuroraBusState?.replace === "function") {
        await window.AuroraBusState.replace(href);
        return;
      }
    } catch (err) {
      console.error("AHPTTBP replace failed:", err);
    }

    location.replace(href);
  }

  function resolveTargetHref(rawHref) {
    const href = String(rawHref || "").trim();

    if (!href) return "";

    if (
      href === "#" ||
      href.toLowerCase().startsWith("javascript:") ||
      href.toLowerCase().startsWith("mailto:") ||
      href.toLowerCase().startsWith("tel:")
    ) {
      return "";
    }

    try {
      return new URL(href, location.href).href;
    } catch {
      return href;
    }
  }

  function findNavigationTarget(target) {
    const el = target?.closest?.(
      "a[href], button[data-href], button[data-url], [data-href], [data-url], #goback, #gobackBtn, .goback-btn, [data-action='goback']"
    );

    if (!el) return null;

    const id = String(el.id || "");
    const action = String(el.getAttribute("data-action") || "");

    /*
      付款送出按鈕不屬於離頁，不攔。
    */
    if (el === submitBtn || id === "AHPTTSBPSubmitBtn") {
      return null;
    }

    /*
      左上返回：
      第 6 步離開後要重新從 AHPTTBI 點付款，
      所以這裡不要回 AHPTTS.html，直接回訂票查詢。
    */
    if (
      id === "goback" ||
      id === "gobackBtn" ||
      action === "goback" ||
      el.classList?.contains("goback-btn")
    ) {
      return {
        element: el,
        href: resolveTargetHref(paymentReentryHref)
      };
    }

    const href =
      el.getAttribute("href") ||
      el.getAttribute("data-href") ||
      el.getAttribute("data-url") ||
      "";

    const resolved = resolveTargetHref(href);

    if (!resolved) return null;

    /*
      同頁錨點不算離開付款頁。
    */
    try {
      const u = new URL(resolved, location.href);

      if (
        u.origin === location.origin &&
        u.pathname === location.pathname &&
        u.search === location.search &&
        u.hash
      ) {
        return null;
      }
    } catch {}

    return {
      element: el,
      href: resolved
    };
  }

  function bindPaymentLeaveGuard() {
    /*
      關閉分頁 / 重新整理 / 瀏覽器直接離頁：
      瀏覽器基於安全限制，通常不顯示自訂文字，只顯示原生確認。
    */
    window.addEventListener("beforeunload", (e) => {
      if (!isPaymentUnfinished()) return;

      e.preventDefault();
      e.returnValue = "";
      return "";
    });

    /*
      menu、左上 goback、一般連結：
      顯示自訂 confirm，確認後用 replace 離開，避免之後返回第 6 步。
    */
    document.addEventListener("click", async (e) => {
      const nav = findNavigationTarget(e.target);

      if (!nav) return;
      if (!isPaymentUnfinished()) return;

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      const ok = window.confirm(LEAVE_MESSAGE);

      if (!ok) {
        return false;
      }

      await goReplace(nav.href);
      return false;
    }, true);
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
        ? `請輸入上方驗證碼，驗證碼有效至 ${data.expiredtime}`
        : "請輸入上方驗證碼，驗證碼有效時間為 5 分鐘";
    }
  }

  async function loadPayment() {
    const member = getMemberFromAuroraState();

    if (!member) {
      state.guardActive = false;
      setMessage("請先登入會員後再使用付款系統");
      await goHref(window.AuroraBusState?.getLoginUrl?.() || "../../login/login.html");
      return;
    }

    state.memberID = member.memberID;
    state.memberName = member.memberName;
    state.orderID = getUrlParam("orderID");
    state.paymentID = getUrlParam("paymentID");

    if (!state.orderID || !state.paymentID) {
      state.guardActive = false;
      setMessage("缺少訂單編號或付款編號，請返回訂票系統首頁");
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
        paymentID: state.paymentID,
        paystate: state.payment?.paystate || "notpaying"
      });
    } catch (err) {
      console.warn("AHPTTSstate 尚未完成或不可用：", err);
    }

    /*
      付款資料成功載入後才啟動離頁守門。
    */
    state.guardActive = true;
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

    state.submitting = true;
    state.guardActive = false;

    submitBtn.disabled = true;
    setMessage("正在支付中，請勿關閉此頁面...", "success");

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
      const paystate = String(data.paystate || "").trim() || "failed";
      const failreason = String(data.failreason || "").trim();

      try {
        window.AHPTTSstate?.updateBooking?.({
          memberID: state.memberID,
          orderID: data.orderID || state.orderID,
          paymentID: data.paymentID || state.paymentID,
          paystate
        });
      } catch (err) {
        console.warn("AHPTTSstate 更新付款狀態失敗：", err);
      }

      const url = new URL(nextHref, window.location.href);
      url.searchParams.set("orderID", data.orderID || state.orderID);
      url.searchParams.set("paymentID", data.paymentID || state.paymentID);
      url.searchParams.set("result", paystate);

      if (failreason) {
        url.searchParams.set("failreason", failreason);
      }

      await goReplace(url.toString());
    } catch (err) {
      console.error("AHPTTBP submit failed:", err);
      setMessage(err.message || "付款驗證失敗");

      state.submitting = false;
      state.guardActive = true;

      submitBtn.disabled = false;
    }
  }

  bindPaymentLeaveGuard();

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
    state.guardActive = false;

    console.error("AHPTTBP init failed:", err);
    setMessage(err.message || "付款資料載入失敗");

    if (summaryBoxEl) {
      summaryBoxEl.innerHTML = "付款資料載入失敗，請返回訂票系統首頁重新操作";
    }

    if (tokenDisplayEl) {
      tokenDisplayEl.textContent = "無法產生驗證碼";
    }
  }
});