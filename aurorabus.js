/* ========================================================================== */
/* [A 模組資訊] aurorabus.js | 首頁專屬腳本：處理橫向快捷導覽列下拉功能與權限守門 */
/* 流程：menu/X/overlay/ESC 開關 → 多組下拉（.menu-group） → 受保護入口攔截 */
/* 依賴狀態：window.AuroraBusState（aurorabusstate.js） */
/* 原則：不改 HTML 結構；避免重複綁定導致提示跳兩次 */
/* ========================================================================== */

"use strict";

(function () {
  const S = () => window.AuroraBusState;

  function qs(sel, root = document) { return root.querySelector(sel); }
  function qsa(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

  // ---------- 入口守門邏輯 (與 aurorabusmenu.js 保持一致) ----------
  function getNeedFromEl(el) {
    const feature = (el.getAttribute("data-feature") || "").toLowerCase();
    const sys = (el.getAttribute("data-system") || "").toUpperCase();
    const href = (el.getAttribute("href") || "").toLowerCase();

    if (feature === "locked") return "locked";
    if (feature === "membercenter" || href.includes("/member/")) return "member";
    if (feature === "ticketing" || sys === "AHPTTS" || href.includes("/ahptts/")) return "member";
    if (sys === "AHPTTBI" || href.includes("/ahpttbi/")) return "member";
    if (feature === "enterprisesystem" || sys === "APTS" || href.includes("/apts/")) return "employee";

    return null;
  }

  function getHrefAbs(el) {
    const href = el.getAttribute("href");
    if (!href) return "";
    try { return new URL(href, location.href).href; } catch { return href; }
  }

  function gateHandler(e) {
    const a = e.currentTarget;
    const need = getNeedFromEl(a);
    if (!need) return;

    if (need === "locked") {
      e.preventDefault();
      return;
    }

    if (!S()) {
      e.preventDefault();
      return;
    }

    const st = S().getState();
    const auth = st?.auth || {};
    const isLogin = auth.isLogin === true;
    const type = auth.type || "guest";

    // 未登入：跳出提示並導向登入頁
    if (!isLogin) {
      e.preventDefault();
      const msg = need === "member"
        ? "該頁面需登入會員帳號，按【確定】前往登入頁面"
        : "該頁面需登入員工帳號，按【確定】前往登入頁面";

      alert(msg);

      try {
        sessionStorage.setItem("loginRedirect", getHrefAbs(a));
        sessionStorage.setItem("loginNeed", need);
      } catch {}

      location.href = S().getLoginUrl();
      return;
    }

    // 已登入且符合身分：放行
    const ok =
      (need === "member" && type === "member") ||
      (need === "employee" && type === "employee");

    if (ok) return;

    // 已登入但身分不符
    e.preventDefault();
    alert("您的帳號沒有權限進入此頁面，請確認是否使用正確的入口或聯繫阿偌亞客運客服中心 (03)495-9758");
  }

  function bindGates() {
    // 針對首頁橫向導覽列內的連結進行守門綁定
    const nav = qs(".aurorabushome-topnav");
    if (!nav) return;

    const links = qsa("a[data-feature], a[data-system], a[href]", nav)
      .filter(a => !!getNeedFromEl(a));

    links.forEach(a => {
      if (a.__AURORA_TOPNAV_GATE_BOUND__) return;
      a.__AURORA_TOPNAV_GATE_BOUND__ = true;
      a.addEventListener("click", gateHandler);
    });
  }

  // ---------- 處理首頁橫向快捷導覽列的下拉選單 ----------
  function bindTopNavToggles() {
    const topNavGroups = qsa(".aurorabushome-topnav__group");
    if (topNavGroups.length === 0) return;

    topNavGroups.forEach(group => {
      const toggle = qs(".aurorabushome-topnav__toggle", group);
      if (!toggle || toggle.__AURORA_TOPNAV_BOUND__) return;
      toggle.__AURORA_TOPNAV_BOUND__ = true;

      toggle.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation(); // 阻止事件冒泡，方便實作點擊空白處關閉

        const isOpen = group.classList.contains("is-open");

        // 關閉其他已開啟的群組
        topNavGroups.forEach(g => {
          if (g !== group) {
            g.classList.remove("is-open");
            const t = qs(".aurorabushome-topnav__toggle", g);
            if (t) t.setAttribute("aria-expanded", "false");
          }
        });

        // 切換自己的狀態
        group.classList.toggle("is-open", !isOpen);
        toggle.setAttribute("aria-expanded", !isOpen ? "true" : "false");
      });
    });

    // 點擊頁面其他空白處時，自動關閉下拉選單
    document.addEventListener("click", () => {
      topNavGroups.forEach(g => {
        g.classList.remove("is-open");
        const t = qs(".aurorabushome-topnav__toggle", g);
        if (t) t.setAttribute("aria-expanded", "false");
      });
    });
  }

  function init() {
    bindTopNavToggles();
    bindGates(); // 初始化時綁定守門邏輯

    // 監聽狀態改變，確保登入或登出後權限同步
    window.addEventListener("AURORA_STATE_CHANGED", () => {
      bindGates();
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
/* ========================================================================== */