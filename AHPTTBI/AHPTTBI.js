/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTBI.js
用途：AHPTTBI 訂票查詢互動
流程：
1) 確認會員登入
2) 載入我的訂票 / 歷史訂票
3) 切換頁籤與關鍵字篩選
4) 我的訂票：未付款且有付款編號可前往付款、未付款與已付款可取消、已付款可查看票據
5) 歷史訂票：取消 / 付款失敗 / 已完成搭乘 / 逾期未付皆可依規則顯示與操作
========================================================================== */

"use strict";

(() => {
  const $ = (id) => document.getElementById(id);

  // PHP 版固定走同層 AHPTTBI.php
  const API_URL = "AHPTTBI.php";
  const PAYMENT_PAGE = "../AHPTTS/AHPTTBP/AHPTTBP.html";
  const TICKET_PAGE = "tickettemplate/tickettemplate.html";

  const CANCEL_ORDER_STATES = ["cancel", "canceled", "cancelled", "deleted"];
  const CANCEL_PAY_STATES = ["cancel", "canceled", "cancelled", "refund", "refunded"];

  const els = {
    titleName: $("AHPTTBITitleName"),
    currentTab: $("AHPTTBICurrentTab"),
    historyTab: $("AHPTTBIHistoryTab"),
    currentPanel: $("AHPTTBICurrentPanel"),
    historyPanel: $("AHPTTBIHistoryPanel"),
    currentList: $("AHPTTBICurrentList"),
    historyList: $("AHPTTBIHistoryList"),
    searchInput: $("AHPTTBISearchInput"),
    refreshBtn: $("AHPTTBIRefreshBtn"),
    message: $("AHPTTBIMessage"),

    modal: $("AHPTTBIConfirmModal"),
    modalTitle: $("AHPTTBIConfirmTitle"),
    modalDesc: $("AHPTTBIConfirmDesc"),
    modalOk: $("AHPTTBIConfirmOkBtn"),
    modalCancel: $("AHPTTBIConfirmCancelBtn"),
    modalClose: $("AHPTTBIConfirmCloseBtn")
  };

  const state = {
    memberID: "",
    memberName: "",
    activeTab: "current",
    currentOrders: [],
    historyOrders: [],
    confirmResolver: null
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function stateText(value) {
    return String(value || "").trim().toLowerCase();
  }

  function isCancelledOrder(order) {
    const orderstate = stateText(order?.orderstate);
    const paystate = stateText(order?.paystate);

    return (
      CANCEL_ORDER_STATES.includes(orderstate) ||
      CANCEL_PAY_STATES.includes(paystate)
    );
  }

  function isPaidOrder(order) {
    const orderstate = stateText(order?.orderstate);
    const paystate = stateText(order?.paystate);

    return orderstate === "paid" || paystate === "success";
  }

  function isFailedOrder(order) {
    const paystate = stateText(order?.paystate);
    return paystate === "failed";
  }

  function parseDepartureAt(order) {
    const traveldate = String(order?.traveldate || "").trim();
    let schedule = String(order?.schedule || "").trim();

    if (!traveldate || !schedule) return null;

    // schedule 若為 HH:mm，補成 HH:mm:ss
    if (/^\d{2}:\d{2}$/.test(schedule)) {
      schedule += ":00";
    }

    const date = new Date(`${traveldate}T${schedule}`);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function isExpiredUnpaidOrder(order) {
    // 後端若已經有提供，優先採用
    if (order?.isExpiredUnpaid === true) return true;

    if (isCancelledOrder(order)) return false;
    if (isPaidOrder(order)) return false;
    if (isFailedOrder(order)) return false;

    const departureAt = parseDepartureAt(order);
    if (!departureAt) return false;

    // 未付款且進入發車前三天，視為逾期未付
    const expiredAt = new Date(departureAt.getTime() - 3 * 24 * 60 * 60 * 1000);
    return new Date() >= expiredAt;
  }

  function getAuroraState() {
    try {
      return window.AuroraBusState?.getState?.() || null;
    } catch (err) {
      console.error("AHPTTBI get AuroraBusState failed:", err);
      return null;
    }
  }

  function getMemberFromState() {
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
      console.error("AHPTTBI href failed:", err);
    }

    location.href = href;
  }

  function setMessage(text, type = "error") {
    if (!els.message) return;

    els.message.textContent = text || "";
    els.message.classList.toggle("is-success", type === "success");
  }

  async function api(payload) {
    const res = await fetch(API_URL, {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json; charset=utf-8"
      },
      body: JSON.stringify(payload || {})
    });

    const json = await res.json().catch(() => null);

    if (!json) {
      throw new Error("後端回傳格式錯誤");
    }

    if (!res.ok || json.ok === false) {
      throw new Error(json.message || `資料讀取失敗：${res.status}`);
    }

    return json.data && typeof json.data === "object"
      ? { ...json, data: json.data }
      : json;
  }

  function normalizeStatus(order) {
    /*
      狀態優先順序：
      1. 已取消：永遠最高優先
      2. 付款失敗
      3. 逾期未付：未付款、未取消、進入發車前三天仍未付款
      4. 已完成搭乘：已付款、未取消、發車時間已過
      5. 付款成功：已付款、未取消、尚未完成搭乘
      6. 待付款
    */

    if (isCancelledOrder(order)) {
      return { text: "已取消", cls: "is-cancelled" };
    }

    if (isFailedOrder(order)) {
      return { text: "付款失敗", cls: "is-failed" };
    }

    if (isExpiredUnpaidOrder(order)) {
      return { text: "逾期未付", cls: "is-expired" };
    }

    if (order.isCompleted === true && isPaidOrder(order)) {
      return { text: "已完成搭乘", cls: "is-completed" };
    }

    if (isPaidOrder(order)) {
      return { text: "付款成功", cls: "is-paid" };
    }

    return { text: "待付款", cls: "is-unpaid" };
  }

  function orderMatchesKeyword(order, keyword) {
    const k = String(keyword || "").trim().toLowerCase();
    if (!k) return true;

    const status = normalizeStatus(order);

    const text = [
      order.orderID,
      order.paymentID,
      order.routeID,
      order.routename,
      order.routedirection,
      order.routestain,
      order.routestafinish,
      order.traveldate,
      order.schedule,
      order.orderstate,
      order.paystate,
      order.paystateText,
      status.text
    ].join(" ").toLowerCase();

    return text.includes(k);
  }

  function buildTicketButton(order) {
    if (order.canViewTicket !== true) return "";
    if (isCancelledOrder(order)) return "";

    return `
      <button
        class="AHPTTBI-order-btn"
        type="button"
        data-action="ticket"
        data-order-id="${escapeHtml(order.orderID)}">
        查看票據
      </button>
    `;
  }

  function buildPayButton(order) {
    if (order.canPay !== true) return "";
    if (isCancelledOrder(order)) return "";
    if (isExpiredUnpaidOrder(order)) return "";

    return `
      <button
        class="AHPTTBI-order-btn"
        type="button"
        data-action="pay"
        data-order-id="${escapeHtml(order.orderID)}"
        data-payment-id="${escapeHtml(order.paymentID)}">
        前往付款
      </button>
    `;
  }

  function buildCancelButton(order) {
    if (order.canCancel !== true) return "";
    if (isCancelledOrder(order)) return "";
    if (isExpiredUnpaidOrder(order)) return "";

    return `
      <button
        class="AHPTTBI-order-btn AHPTTBI-order-btn--danger"
        type="button"
        data-action="cancel"
        data-order-id="${escapeHtml(order.orderID)}">
        取消訂單
      </button>
    `;
  }

  function buildHideButton(order, type) {
    if (type !== "history" || order.canHide !== true) return "";

    return `
      <button
        class="AHPTTBI-order-btn AHPTTBI-order-btn--ghost"
        type="button"
        data-action="hide"
        data-order-id="${escapeHtml(order.orderID)}">
        從歷史訂單移除
      </button>
    `;
  }

  function renderOrderCard(order, type) {
    const status = normalizeStatus(order);
    const full = Number(order.fullticketvalue || 0);
    const half = Number(order.halfticketvalue || 0);
    const total = full + half;

    const actions = [
      buildPayButton(order),
      buildTicketButton(order),
      buildCancelButton(order),
      buildHideButton(order, type)
    ].filter(Boolean).join("");

    return `
      <article class="AHPTTBI-order-card">
        <header class="AHPTTBI-order-head">
          <div class="AHPTTBI-order-title">訂單 ${escapeHtml(order.orderID || "未確認")}</div>
          <div class="AHPTTBI-order-badge ${status.cls}">${escapeHtml(status.text)}</div>
        </header>

        <section class="AHPTTBI-order-grid" aria-label="訂單內容">
          <div><strong>付款編號：</strong>${escapeHtml(order.paymentID || "無付款紀錄")}</div>
          <div><strong>訂單日期：</strong>${escapeHtml(order.orderdate || "未確認")}</div>
          <div><strong>路線：</strong>${escapeHtml(order.routeID || "未確認")} ${escapeHtml(order.routename || "")}</div>
          <div><strong>方向：</strong>${escapeHtml(order.routedirection || "未確認")}</div>
          <div><strong>搭乘日期：</strong>${escapeHtml(order.traveldate || "未確認")}</div>
          <div><strong>時刻：</strong>${escapeHtml(order.schedule || "未確認")}</div>
          <div><strong>起訖站：</strong>${escapeHtml(order.routestain || "未確認")} → ${escapeHtml(order.routestafinish || "未確認")}</div>
          <div><strong>票數：</strong>全票 ${full} 張 / 半票 ${half} 張 / 共 ${total} 張</div>
          <div><strong>總金額：</strong><span class="AHPTTBI-order-money">${Number(order.orderprice || 0)}</span> 元</div>
          <div><strong>付款狀態：</strong>${escapeHtml(order.paystateText || status.text || order.paystate || "未確認")}</div>
        </section>

        <footer class="AHPTTBI-order-actions">
          ${actions || `<button class="AHPTTBI-order-btn" type="button" disabled>無可用操作</button>`}
        </footer>
      </article>
    `;
  }

  function renderList() {
    const keyword = els.searchInput?.value || "";

    const current = state.currentOrders.filter((order) => orderMatchesKeyword(order, keyword));
    const history = state.historyOrders.filter((order) => orderMatchesKeyword(order, keyword));

    if (els.currentList) {
      els.currentList.innerHTML = current.length
        ? current.map((order) => renderOrderCard(order, "current")).join("")
        : "目前沒有符合條件的訂單";
    }

    if (els.historyList) {
      els.historyList.innerHTML = history.length
        ? history.map((order) => renderOrderCard(order, "history")).join("")
        : "目前沒有符合條件的歷史訂單";
    }
  }

  function setActiveTab(tab) {
    state.activeTab = tab === "history" ? "history" : "current";
    const isCurrent = state.activeTab === "current";

    els.currentTab?.classList.toggle("is-active", isCurrent);
    els.historyTab?.classList.toggle("is-active", !isCurrent);
    els.currentTab?.setAttribute("aria-selected", isCurrent ? "true" : "false");
    els.historyTab?.setAttribute("aria-selected", !isCurrent ? "true" : "false");

    els.currentPanel?.classList.toggle("is-hidden", !isCurrent);
    els.historyPanel?.classList.toggle("is-hidden", isCurrent);
  }

  function openConfirm({ title, desc }) {
    if (!els.modal) {
      return Promise.resolve(window.confirm(desc || title || "是否確定？"));
    }

    els.modalTitle.textContent = title || "操作確認";
    els.modalDesc.textContent = desc || "請確認是否執行此操作";

    els.modal.classList.remove("is-hidden");
    els.modal.setAttribute("aria-hidden", "false");

    setTimeout(() => {
      els.modalOk?.focus();
    }, 0);

    return new Promise((resolve) => {
      state.confirmResolver = resolve;
    });
  }

  function closeConfirm(result) {
    if (els.modal) {
      const active = document.activeElement;

      if (active && els.modal.contains(active)) {
        active.blur();
      }

      els.modal.classList.add("is-hidden");
      els.modal.setAttribute("aria-hidden", "true");
    }

    if (typeof state.confirmResolver === "function") {
      const resolver = state.confirmResolver;
      state.confirmResolver = null;
      resolver(result === true);
    }
  }

  async function loadOrders() {
    setMessage("訂單資料載入中...", "success");

    const json = await api({
      action: "listOrders",
      memberID: state.memberID
    });

    state.currentOrders = Array.isArray(json.data?.currentOrders) ? json.data.currentOrders : [];
    state.historyOrders = Array.isArray(json.data?.historyOrders) ? json.data.historyOrders : [];

    renderList();
    setMessage("訂單資料載入完成", "success");
  }

  async function cancelOrder(orderID) {
    const ok = await openConfirm({
      title: "取消訂單",
      desc: `確定要取消訂單 ${orderID} 嗎？取消後會同步更新座位數，並移入歷史訂單`
    });

    if (!ok) return;

    const json = await api({
      action: "cancelOrder",
      memberID: state.memberID,
      orderID
    });

    setMessage(json.message || "訂單已取消", "success");
    await loadOrders();
  }

  async function hideHistoryOrder(orderID) {
    const ok = await openConfirm({
      title: "移除歷史訂單",
      desc: `確定要從歷史訂單移除 ${orderID} 嗎？此操作僅會隱藏，不會刪除交易紀錄`
    });

    if (!ok) return;

    const json = await api({
      action: "hideHistoryOrder",
      memberID: state.memberID,
      orderID
    });

    setMessage(json.message || "歷史訂單已隱藏", "success");
    await loadOrders();
  }

  async function goPayment(orderID, paymentID) {
    if (!orderID || !paymentID) {
      setMessage("缺少訂單編號或付款編號，無法前往付款頁");
      return;
    }

    const url = new URL(PAYMENT_PAGE, window.location.href);
    url.searchParams.set("orderID", orderID);
    url.searchParams.set("paymentID", paymentID);

    await goHref(url.toString());
  }

  async function goTicket(orderID) {
    if (!orderID) {
      setMessage("缺少訂單編號，無法查看票據");
      return;
    }

    const url = new URL(TICKET_PAGE, window.location.href);
    url.searchParams.set("orderID", orderID);

    await goHref(url.toString());
  }

  function bindOrderActions() {
    document.addEventListener("click", async (e) => {
      const btn = e.target?.closest?.("[data-action]");
      if (!btn) return;

      const action = btn.getAttribute("data-action");
      const orderID = String(btn.getAttribute("data-order-id") || "").trim();
      const paymentID = String(btn.getAttribute("data-payment-id") || "").trim();

      try {
        if (action === "pay") {
          await goPayment(orderID, paymentID);
          return;
        }

        if (action === "ticket") {
          await goTicket(orderID);
          return;
        }

        if (action === "cancel") {
          await cancelOrder(orderID);
          return;
        }

        if (action === "hide") {
          await hideHistoryOrder(orderID);
        }
      } catch (err) {
        console.error("AHPTTBI action failed:", err);
        setMessage(err.message || "操作失敗，請稍後再試");
      }
    });
  }

  function bindModal() {
    els.modalOk?.addEventListener("click", () => closeConfirm(true));
    els.modalCancel?.addEventListener("click", () => closeConfirm(false));
    els.modalClose?.addEventListener("click", () => closeConfirm(false));

    document.addEventListener("click", (e) => {
      if (e.target?.getAttribute?.("data-close") === "AHPTTBIConfirm") {
        closeConfirm(false);
      }
    });
  }

  async function init() {
    const member = getMemberFromState();

    if (!member) {
      alert("需登入會員帳號方可進入訂票查詢頁面");
      await goHref(window.AuroraBusState?.getLoginUrl?.() || "../login/login.html");
      return;
    }

    state.memberID = member.memberID;
    state.memberName = member.memberName;

    if (els.titleName) {
      els.titleName.textContent = state.memberName || state.memberID || "user";
    }

    els.currentTab?.addEventListener("click", () => setActiveTab("current"));
    els.historyTab?.addEventListener("click", () => setActiveTab("history"));
    els.searchInput?.addEventListener("input", renderList);
    els.refreshBtn?.addEventListener("click", () => {
      loadOrders().catch((err) => setMessage(err.message || "載入失敗"));
    });

    bindModal();
    bindOrderActions();
    setActiveTab("current");

    try {
      await loadOrders();
    } catch (err) {
      console.error("AHPTTBI init failed:", err);
      setMessage(err.message || "訂單資料載入失敗");
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();