/* ========================================================================== */
/* [A 模組資訊] aurorabusmenu.js | 全站共用：右側滑入式選單 + 入口守門 */
/* 流程：menu/X/overlay/ESC 開關 → 路線下拉 → 受保護入口攔截(ticketing/APTS/member) */
/* 依賴狀態：window.AuroraBusState（aurorabusstate.js） */
/* 原則：不改 HTML 結構；避免重複綁定導致提示跳兩次 */
/* ========================================================================== */

"use strict";

(function () {
  if (window.__AURORA_MENU_INIT__) return;
  window.__AURORA_MENU_INIT__ = true;

  const S = () => window.AuroraBusState;

  function qs(sel, root = document) { return root.querySelector(sel); }
  function qsa(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

  function getEls() {
    return {
      menuBtn: qs("#menuBtn, .menu-btn, [data-action='menu']"),
      sideMenu: qs("#sideMenu, .side-menu"),
      closeBtn: qs("#closeMenu, .side-menu__close, [data-action='closeMenu']"),
      overlay: qs("#overlay, .overlay"),
      routeGroup: qs("#routeGroup"),
      routeToggle: qs("#routeToggle"),
    };
  }

  function openMenu() {
    const { sideMenu, overlay } = getEls();
    if (sideMenu) sideMenu.classList.add("is-open");
    if (overlay) overlay.classList.add("is-open");
    document.body.classList.add("no-scroll");
  }

  function closeMenu() {
    const { sideMenu, overlay } = getEls();
    if (sideMenu) sideMenu.classList.remove("is-open");
    if (overlay) overlay.classList.remove("is-open");
    document.body.classList.remove("no-scroll");
  }

  function toggleRoute() {
    const { routeGroup, routeToggle } = getEls();
    if (!routeGroup || !routeToggle) return;

    const isOpen = routeGroup.classList.toggle("is-open");
    routeToggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
  }

  // ✅ 統一帳戶區 DOM：包成 .menu-account（讓 CSS 一致）
  function normalizeMenuAccountBlock() {
    const { sideMenu } = getEls();
    if (!sideMenu) return;

    const nav = qs(".side-menu__nav", sideMenu);
    if (!nav) return;

    const img =
      qs("#menuaccountimg, #menuaccounting, .menu-accountimg, .menu-accounting", nav);
    const name =
      qs("#menuaccount, .menu-accounttext, .menu-aaccounttext", nav);

    if (!img || !name) return;

    const wrapNow = img.closest(".menu-account");
    if (wrapNow && name.closest(".menu-account") === wrapNow) return;

    const wrap = document.createElement("div");
    wrap.className = "menu-account";
    nav.insertBefore(wrap, img);

    wrap.appendChild(img);
    wrap.appendChild(name);
  }

  // 入口需求判定
  function getNeedFromEl(el) {
    const feature = (el.getAttribute("data-feature") || "").toLowerCase();
    const sys = (el.getAttribute("data-system") || "").toUpperCase();
    const href = (el.getAttribute("href") || "").toLowerCase();

    // ✅ 會員中心入口（menu：帳戶那個 a）
    if (feature === "membercenter" || href.includes("/member/")) return "member";

    // ✅ 國道客運訂票系統：會員限定
    if (feature === "ticketing" || sys === "AHPTTS" || href.includes("/ahptts/")) return "member";

    // ✅ 國道客運訂票查詢：會員限定
    if (feature === "ticketing" || sys === "AHPTTBI" || href.includes("/ahpttbi/")) return "member";

    // ✅ 客運企業系統：員工限定
    if (feature === "enterprisesystem" || sys === "APTS" || href.includes("/apts/")) return "employee";

    return null;
  }

  function getHrefAbs(el) {
    const href = el.getAttribute("href");
    if (!href) return "";
    try { return new URL(href, location.href).href; } catch { return href; }
  }

  // ✅ 統一守門：先判斷「未登入」→ 再判斷「登入但身分不符」
  function gateHandler(e) {
    const a = e.currentTarget;
    const need = getNeedFromEl(a);
    if (!need) return;

    // ✅ 沒有 AuroraBusState：一律不放行（避免破洞）
    if (!S()) {
      e.preventDefault();
      alert("系統狀態模組未載入（AuroraBusState），請確認 aurorabusstate.js 已先於 aurorabusmenu.js 載入");
      return;
    }

    const st = S().getState();
    const auth = st?.auth || {};
    const isLogin = auth.isLogin === true;
    const type = auth.type || "guest";

    // 導登入頁
    const goLogin = () => {
      try {
        sessionStorage.setItem("loginRedirect", getHrefAbs(a));
        sessionStorage.setItem("loginNeed", need);
      } catch {}
      location.href = S().getLoginUrl();
    };

    // ✅ 1) 未登入：只 alert，不要顯示「目前登入身分為員工/會員」這種鬼話
    if (!isLogin) {
      e.preventDefault();

      const msg =
        need === "member"
          ? "該頁面需登入會員帳號，按【確定】前往登入頁面"
          : "該頁面需登入員工帳號，按【確定】前往登入頁面";

      alert(msg);
      goLogin();
      return;
    }

    // ✅ 2) 已登入但身分不符：才用 confirm（有取消）
    const ok =
      (need === "member" && type === "member") ||
      (need === "employee" && type === "employee");

    if (ok) return; // 放行

    e.preventDefault();

    const msg =
      need === "member"
        ? "目前登入身分為員工，需登入會員帳號\n按【確定】前往登入頁面\n按【取消】停留在此頁面"
        : "目前登入身分為會員，需登入員工帳號\n按【確定】前往登入頁面\n按【取消】停留在此頁面";

    const go = confirm(msg);
    if (!go) return;

    // 記錄登入後回跳
    goLogin();
  }

  function bindGates() {
    const { sideMenu } = getEls();
    if (!sideMenu) return;

    // 只抓「可能需要守門」的連結
    const links = qsa("a[data-feature], a[data-system], a[href]", sideMenu)
      .filter(a => !!getNeedFromEl(a));

    links.forEach(a => {
      if (a.__AURORA_GATE_BOUND__) return;
      a.__AURORA_GATE_BOUND__ = true;
      a.addEventListener("click", gateHandler);
    });
  }

  function init() {
    const { menuBtn, closeBtn, overlay, routeToggle } = getEls();

    normalizeMenuAccountBlock();

    if (menuBtn) menuBtn.addEventListener("click", (e) => { e.preventDefault(); openMenu(); });
    if (closeBtn) closeBtn.addEventListener("click", (e) => { e.preventDefault(); closeMenu(); });
    if (overlay) overlay.addEventListener("click", () => closeMenu());

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMenu();
    });

    if (routeToggle) {
      if (!routeToggle.hasAttribute("aria-expanded")) routeToggle.setAttribute("aria-expanded", "false");
      routeToggle.addEventListener("click", (e) => { e.preventDefault(); toggleRoute(); });
    }

    bindGates();

    window.addEventListener("AURORA_STATE_CHANGED", () => {
      normalizeMenuAccountBlock();
      bindGates();
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
/* ========================================================================== */