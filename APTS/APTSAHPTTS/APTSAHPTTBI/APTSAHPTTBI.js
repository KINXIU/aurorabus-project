/* ========================================================================== 
[A 模組資訊]
檔案名稱：APTSAHPTTBI.js
用途：APTSAHPTTBI 訂票系統訂單異動後台互動
流程：
1) 載入訂單
2) 依關鍵字 / 訂單狀態 / 篩選條件查詢
3) 僅顯示未付與已付訂單
4) 僅未付與已付訂單可取消
========================================================================== */

"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const API_URL = "APTSAHPTTBI.php";

  const els = {
    keyword: $("keywordInput"),
    orderState: $("orderStateSelect"),
    sort: $("sortSelect"),
    dateFrom: $("dateFromInput"),
    dateTo: $("dateToInput"),
    btnSearch: $("btnSearch"),
    btnClear: $("btnClear"),
    btnReload: $("btnReload"),
    currentList: $("currentList"),
    message: $("APTSAHPTTBIMessage"),
    modal: $("confirmModal"),
    modalTitle: $("confirmTitle"),
    modalDesc: $("confirmDesc"),
    modalOk: $("confirmOkBtn"),
    modalCancel: $("confirmCancelBtn"),
    modalClose: $("confirmCloseBtn"),
  };

  const state = {
    orders: [],
    confirmResolver: null,
    loading: false,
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

  function setMessage(text = "", type = "") {
    if (!els.message) return;
    els.message.textContent = text;
    els.message.classList.toggle("is-error", type === "error");
    els.message.classList.toggle("is-success", type === "success");
  }

  async function api(payload) {
    const res = await fetch(API_URL, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload || {}),
    });

    const json = await res.json().catch(() => null);
    if (!json) throw new Error(`後端回傳格式錯誤 HTTP ${res.status}`);
    if (!res.ok || json.ok === false) throw new Error(json.message || `操作失敗 HTTP ${res.status}`);
    return json;
  }

  function normalizeOrderState(order) {
    const orderstate = stateText(order?.orderstate);
    if (orderstate === "paid") return { text: "已付", cls: "is-paid" };
    return { text: "未付", cls: "is-unpaid" };
  }

  function canCancelOrder(order) {
    const orderstate = stateText(order?.orderstate);
    return orderstate === "notpaying" || orderstate === "paid";
  }

  function getFilters() {
    return {
      keyword: String(els.keyword?.value || "").trim(),
      orderstate: String(els.orderState?.value || "").trim(),
      sortBy: String(els.sort?.value || "orderID").trim(),
      dateFrom: String(els.dateFrom?.value || "").trim(),
      dateTo: String(els.dateTo?.value || "").trim(),
    };
  }

  function validateFilters(filters) {
    if (!['orderID', 'orderdate', 'traveldate'].includes(filters.sortBy)) {
      return "篩選排序條件不正確";
    }

    if (filters.orderstate && !["notpaying", "paid"].includes(filters.orderstate)) {
      return "訂單狀態僅能查詢未付或已付";
    }

    if (filters.sortBy === "orderID") return "";

    if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo) {
      return "起始日期不可大於結束日期";
    }

    return "";
  }

  function syncSortByUI() {
    // 篩選下拉在本模組代表下方資料排序依據，不控制搜尋框或日期欄位
  }

  function renderOrderCard(order) {
    const status = normalizeOrderState(order);
    const full = Number(order.fullticketvalue || 0);
    const half = Number(order.halfticketvalue || 0);
    const total = full + half;

    const actions = canCancelOrder(order) && order.canCancel === true
      ? `
        <button class="APTSAHPTTBI-order-btn APTSAHPTTBI-order-btn--danger" type="button" data-action="cancel" data-order-id="${escapeHtml(order.orderID)}">
          取消訂單
        </button>
      `
      : `<button class="APTSAHPTTBI-order-btn" type="button" disabled>無可用操作</button>`;

    return `
      <article class="APTSAHPTTBI-order-card">
        <header class="APTSAHPTTBI-order-head">
          <div class="APTSAHPTTBI-order-title">訂單 ${escapeHtml(order.orderID || "未確認")}</div>
          <div class="APTSAHPTTBI-order-badge ${status.cls}">${escapeHtml(status.text)}</div>
        </header>

        <section class="APTSAHPTTBI-order-grid" aria-label="訂單內容">
          <div><strong>會員編號：</strong>${escapeHtml(order.memberID || "未確認")}</div>
          <div><strong>付款編號：</strong>${escapeHtml(order.paymentID || "無付款紀錄")}</div>
          <div><strong>訂單日期：</strong>${escapeHtml(order.orderdate || "未確認")}</div>
          <div><strong>搭乘日期：</strong>${escapeHtml(order.traveldate || "未確認")}</div>
          <div><strong>路線：</strong>${escapeHtml(order.routeID || "未確認")} ${escapeHtml(order.routename || "")}</div>
          <div><strong>方向：</strong>${escapeHtml(order.routedirection || "未確認")}</div>
          <div><strong>時刻：</strong>${escapeHtml(order.schedule || "未確認")}</div>
          <div><strong>起訖站：</strong>${escapeHtml(order.routestain || "未確認")} → ${escapeHtml(order.routestafinish || "未確認")}</div>
          <div><strong>票數：</strong>全票 ${full} 張 / 半票 ${half} 張 / 共 ${total} 張</div>
          <div><strong>總金額：</strong><span class="APTSAHPTTBI-order-money">${Number(order.orderprice || 0)}</span> 元</div>
          <div><strong>訂單狀態：</strong>${escapeHtml(status.text)}</div>
        </section>

        <footer class="APTSAHPTTBI-order-actions">
          ${actions}
        </footer>
      </article>
    `;
  }

  function renderList() {
    if (!els.currentList) return;
    els.currentList.innerHTML = state.orders.length
      ? state.orders.map((order) => renderOrderCard(order)).join("")
      : `<div class="APTSAHPTTBI-empty">目前沒有符合條件的訂單</div>`;
  }

  async function loadOrders() {
    if (state.loading) return;

    const filters = getFilters();
    const validation = validateFilters(filters);
    if (validation) {
      setMessage(validation, "error");
      return;
    }

    state.loading = true;
    if (els.btnSearch) els.btnSearch.disabled = true;
    setMessage("訂單資料查詢中...", "success");

    try {
      const json = await api({ action: "listOrders", filters });
      state.orders = Array.isArray(json.data?.orders) ? json.data.orders : [];
      renderList();
      setMessage(json.message || "訂單資料查詢完成", "success");
    } catch (err) {
      console.error("APTSAHPTTBI loadOrders failed:", err);
      setMessage(err.message || "訂單資料查詢失敗", "error");
    } finally {
      state.loading = false;
      if (els.btnSearch) els.btnSearch.disabled = false;
    }
  }

  function openConfirm({ title, desc }) {
    if (!els.modal) return Promise.resolve(window.confirm(desc || title || "是否確定執行？"));

    els.modalTitle.textContent = title || "操作確認";
    els.modalDesc.textContent = desc || "請確認是否執行此操作";
    els.modal.classList.remove("is-hidden");
    els.modal.setAttribute("aria-hidden", "false");
    setTimeout(() => els.modalOk?.focus(), 0);

    return new Promise((resolve) => {
      state.confirmResolver = resolve;
    });
  }

  function closeConfirm(result) {
    els.modal?.classList.add("is-hidden");
    els.modal?.setAttribute("aria-hidden", "true");

    if (typeof state.confirmResolver === "function") {
      const resolver = state.confirmResolver;
      state.confirmResolver = null;
      resolver(result === true);
    }
  }

  async function cancelOrder(orderID) {
    const ok = await openConfirm({
      title: "取消訂單",
      desc: `此操作會同步更新該班次座位數，確定將取消訂單 ${orderID}？`,
    });

    if (!ok) return;

    setMessage("訂單取消處理中...", "success");
    const json = await api({ action: "cancelOrder", orderID });
    setMessage(json.message || "訂單已取消", "success");
    await loadOrders();
  }

  function clearFilters() {
    if (els.keyword) els.keyword.value = "";
    if (els.orderState) els.orderState.value = "";
    if (els.sort) els.sort.value = "orderID";
    if (els.dateFrom) els.dateFrom.value = "";
    if (els.dateTo) els.dateTo.value = "";
    syncSortByUI();
    setMessage("查詢條件已清除");
  }

  function bindEvents() {
    els.btnSearch?.addEventListener("click", loadOrders);
    els.btnClear?.addEventListener("click", clearFilters);
    els.btnReload?.addEventListener("click", () => location.reload());
    els.sort?.addEventListener("change", syncSortByUI);

    [els.keyword, els.orderState, els.sort, els.dateFrom, els.dateTo]
      .filter(Boolean)
      .forEach((el) => {
        el.addEventListener("keydown", (event) => {
          if (event.key === "Enter") loadOrders();
        });
      });

    document.addEventListener("click", async (event) => {
      const btn = event.target?.closest?.("[data-action]");
      if (!btn) return;

      const action = btn.getAttribute("data-action");
      const orderID = String(btn.getAttribute("data-order-id") || "").trim();
      if (!orderID) return;

      try {
        if (action === "cancel") await cancelOrder(orderID);
      } catch (err) {
        console.error("APTSAHPTTBI action failed:", err);
        setMessage(err.message || "操作失敗，請稍後再試", "error");
      }
    });

    els.modalOk?.addEventListener("click", () => closeConfirm(true));
    els.modalCancel?.addEventListener("click", () => closeConfirm(false));
    els.modalClose?.addEventListener("click", () => closeConfirm(false));
    document.addEventListener("click", (event) => {
      if (event.target?.getAttribute?.("data-close") === "confirm") closeConfirm(false);
    });
  }

  function init() {
    bindEvents();
    syncSortByUI();
    loadOrders();
  }

  document.addEventListener("DOMContentLoaded", init);
})();