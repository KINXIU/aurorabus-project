/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTBPresult.js
用途：AHPTTS 第 7 步｜付款結果查詢與顯示
流程：
1) 讀取 URL orderID / paymentID
2) 呼叫 AHPTTBPresult.php?action=getPaymentResult
3) 查詢訂單表、付款資料表、付款驗證token
4) 三表皆成功則顯示成功，否則顯示失敗
5) 圖片下方只保留一個付款結果文字
6) 回首頁使用 AHPTTSstate.replace，不保留第 7 步瀏覽器歷史紀錄
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const statusTitleEl = document.getElementById("AHPTTSBPresultStatusTitle");
  const resultImageEl = document.getElementById("AHPTTSBPresultImage");
  const summaryBoxEl = document.getElementById("AHPTTSBPresultSummaryBox");
  const messageEl = document.getElementById("AHPTTSBPresultMessage");
  const homeBtn = document.getElementById("AHPTTSBPresultHomeBtn");

  const homeHref = document.body.dataset.homeHref || "../AHPTTS.html";
  const RESULT_API = "AHPTTBPresult.php";

  const OK_IMAGE = "../../輔助檔案/html圖片素材/OK.png";
  const ERROR_IMAGE = "../../輔助檔案/html圖片素材/ERROR.png";

  const state = {
    memberID: "",
    memberName: "",
    orderID: "",
    paymentID: "",
    result: null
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
      console.error("AHPTTBPresult get AuroraBusState failed:", err);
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
      if (typeof window.AHPTTSstate?.href === "function") {
        await window.AHPTTSstate.href(href);
        return;
      }

      if (typeof window.AuroraBusState?.href === "function") {
        await window.AuroraBusState.href(href);
        return;
      }
    } catch (err) {
      console.error("AHPTTBPresult href failed:", err);
    }

    location.href = href;
  }

  async function goReplace(target) {
    const href = String(target || "").trim();
    if (!href) return;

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
      console.error("AHPTTBPresult replace failed:", err);
    }

    location.replace(href);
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

  function renderResult() {
    if (!summaryBoxEl) return;

    const r = state.result || {};
    const isSuccess = r.finalResult === "success";

    if (statusTitleEl) {
      statusTitleEl.classList.remove("is-success", "is-failed");
      statusTitleEl.textContent = "付款結果";
    }

    if (resultImageEl) {
      resultImageEl.src = isSuccess ? OK_IMAGE : ERROR_IMAGE;
      resultImageEl.alt = isSuccess ? "付款成功" : "付款失敗";
    }

    const statusClass = isSuccess
      ? "AHPTTSBPresult-success"
      : "AHPTTSBPresult-failed";

    const statusText = isSuccess ? "付款成功" : "付款失敗";

    summaryBoxEl.innerHTML = `
      <div class="${statusClass}">${statusText}</div>
      <hr>
      <div>訂單編號：${r.orderID || state.orderID || "未確認"}</div>
      <div>付款編號：${r.paymentID || state.paymentID || "未確認"}</div>
      <hr>
      <div>路線：${r.routeID || "未確認"}${r.routename ? ` ${r.routename}` : ""}</div>
      <div>方向：${r.routedirection || "未確認"}</div>
      <div>搭乘日期：${r.traveldate || "未確認"}</div>
      <div>時刻：${timeText(r.schedule) || "未確認"}</div>
      <div>起訖站點：${r.routestain || "未確認"} → ${r.routestafinish || "未確認"}</div>
      <hr>
      <div>全票：${Number(r.fullticketvalue || 0)} 張</div>
      <div>半票：${Number(r.halfticketvalue || 0)} 張</div>
      <div>總金額：<span class="AHPTTSBPresult-money">${Number(r.orderprice || 0)}</span> 元</div>
      ${r.failreason ? `<hr><div>失敗原因：${r.failreason}</div>` : ""}
    `;

    setMessage("");
  }

  async function loadResult() {
    const member = getMemberFromAuroraState();

    if (!member) {
      setMessage("請先登入會員後再查詢付款結果");
      await goHref(window.AuroraBusState?.getLoginUrl?.() || "../../login/login.html");
      return;
    }

    state.memberID = member.memberID;
    state.memberName = member.memberName;
    state.orderID = getUrlParam("orderID");
    state.paymentID = getUrlParam("paymentID");

    if (!state.orderID || !state.paymentID) {
      setMessage("缺少訂單編號或付款編號，無法查詢付款結果");
      return;
    }

    const json = await fetchJSON(RESULT_API, {
      action: "getPaymentResult",
      memberID: state.memberID,
      orderID: state.orderID,
      paymentID: state.paymentID
    });

    state.result = json.data || {};
    renderResult();

    try {
      window.AHPTTSstate?.setStep?.(7);
      window.AHPTTSstate?.updateBooking?.({
        memberID: state.memberID,
        orderID: state.orderID,
        paymentID: state.paymentID,
        finalResult: state.result.finalResult || "failed"
      });
    } catch (err) {
      console.warn("AHPTTSstate 尚未完成或不可用：", err);
    }
  }

  if (homeBtn) {
    homeBtn.addEventListener("click", () => {
      goReplace(homeHref);
    });
  }

  try {
    await loadResult();
  } catch (err) {
    console.error("AHPTTBPresult init failed:", err);
    setMessage(err.message || "付款結果載入失敗");

    if (statusTitleEl) {
      statusTitleEl.textContent = "付款結果";
      statusTitleEl.classList.remove("is-success");
      statusTitleEl.classList.add("is-failed");
    }

    if (resultImageEl) {
      resultImageEl.src = ERROR_IMAGE;
      resultImageEl.alt = "付款結果載入失敗";
    }

    if (summaryBoxEl) {
      summaryBoxEl.innerHTML = `
        <div class="AHPTTSBPresult-failed">付款結果載入失敗</div>
      `;
    }
  }
});