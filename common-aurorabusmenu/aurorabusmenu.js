/* ========================================================================== */
/* [A 模組資訊] aurorabusmenu.js | 全站共用：右側滑入式選單 + 入口守門 + 一般導頁 Loading */
/* 流程：載入 menu HTML → menu 開關 → 下拉群組 → 權限入口守門 → 一般 a/form 導頁 Loading */
/* 依賴：window.AuroraBusState、window.AuroraBusLogoAnimation */
/* 原則：goback/state 仍各自獨立；本檔只處理 menu 與一般頁面導頁 */
/* ========================================================================== */

"use strict";

(function () {
  if (window.__AURORA_MENU_INIT__) return;
  window.__AURORA_MENU_INIT__ = true;

  const S = () => window.AuroraBusState;

  function qs(sel, root = document) {
    return root.querySelector(sel);
  }

  function qsa(sel, root = document) {
    return Array.from(root.querySelectorAll(sel));
  }

  let suppressOutsideClickUntil = 0;

  function preventEvent(e) {
    e.preventDefault();
    e.stopPropagation();

    if (typeof e.stopImmediatePropagation === "function") {
      e.stopImmediatePropagation();
    }
  }

  function suppressFollowupClick() {
    suppressOutsideClickUntil = Date.now() + 500;
  }

  function shouldSuppressFollowupClick() {
    return Date.now() < suppressOutsideClickUntil;
  }

  function getRootPath() {
    return document.body?.dataset?.root || "";
  }

  /* --------------------------------------------------------------------------
     [B] 載入 Menu HTML
     -------------------------------------------------------------------------- */

  async function loadMenuHtml() {
    const root = document.getElementById("aurorabus-menu-root");

    if (!root) return;
    if (root.dataset.loaded === "true") return;

    const base = getRootPath();

    const res = await fetch(`${base}common-aurorabusmenu/aurorabusmenu.html`);

    if (!res.ok) {
      throw new Error(`aurorabusmenu.html 載入失敗：${res.status}`);
    }

    let html = await res.text();
    html = html.replaceAll("{{ROOT}}", base);

    root.innerHTML = html;

    const bg = document.querySelector(".menubackgroundcolor-bg");
    const footer = document.getElementById("Footer");

    if (bg && footer) {
      bg.appendChild(footer);
    }

    root.dataset.loaded = "true";

    window.dispatchEvent(new CustomEvent("AURORA_MENU_LOADED"));
  }

  function getEls() {
    return {
      menuBtn: qs("#menuBtn, .menu-btn, [data-action='menu']"),
      sideMenu: qs("#sideMenu, .side-menu"),
      closeBtn: qs("#closeMenu, .side-menu__close, [data-action='closeMenu']"),
      overlay: qs("#overlay, .overlay")
    };
  }

  /* --------------------------------------------------------------------------
     [C] Menu 開關
     -------------------------------------------------------------------------- */

  function openMenu() {
    const { sideMenu, overlay, menuBtn } = getEls();

    if (sideMenu) {
      sideMenu.inert = false;
      sideMenu.classList.add("is-open");
    }

    if (overlay) {
      overlay.inert = false;
      overlay.classList.add("is-open");
      overlay.setAttribute("aria-hidden", "false");
    }

    if (menuBtn) {
      menuBtn.setAttribute("aria-expanded", "true");
    }

    document.body.classList.add("no-scroll");
  }

  function closeMenu() {
    const { sideMenu, overlay, menuBtn } = getEls();

    if (sideMenu && document.activeElement && sideMenu.contains(document.activeElement)) {
      document.activeElement.blur();

      if (menuBtn && typeof menuBtn.focus === "function") {
        menuBtn.focus({ preventScroll: true });
      }
    }

    if (sideMenu) {
      sideMenu.classList.remove("is-open");
      sideMenu.inert = true;
    }

    if (overlay) {
      overlay.classList.remove("is-open");
      overlay.setAttribute("aria-hidden", "true");
      overlay.inert = true;
    }

    if (menuBtn) {
      menuBtn.setAttribute("aria-expanded", "false");
    }

    document.body.classList.remove("no-scroll");
  }

  function isMenuOpen() {
    const { sideMenu } = getEls();
    return Boolean(sideMenu?.classList.contains("is-open"));
  }

  function isInsideMenuControl(target) {
    const { sideMenu, menuBtn } = getEls();

    if (!target) return false;
    if (sideMenu && sideMenu.contains(target)) return true;
    if (menuBtn && menuBtn.contains(target)) return true;

    return false;
  }

  function stopOutsideMenuEvent(e) {
    if (!isMenuOpen()) {
      if (shouldSuppressFollowupClick()) {
        preventEvent(e);
      }

      return;
    }

    if (isInsideMenuControl(e.target)) return;

    preventEvent(e);
    suppressFollowupClick();

    closeMenu();
  }

  function stopOutsideMenuPointerEvent(e) {
    if (!isMenuOpen()) {
      if (shouldSuppressFollowupClick()) {
        preventEvent(e);
      }

      return;
    }

    if (isInsideMenuControl(e.target)) return;

    preventEvent(e);
    suppressFollowupClick();

    closeMenu();
  }

  /* --------------------------------------------------------------------------
     [D] 多組下拉
     -------------------------------------------------------------------------- */

  function bindGroupToggles() {
    const { sideMenu } = getEls();

    if (!sideMenu) return;

    const groups = qsa(".menu-group", sideMenu);

    groups.forEach((group) => {
      const toggle = qs(".menu-group__toggle", group);

      if (!toggle || toggle.__AURORA_GROUP_BOUND__) return;

      toggle.__AURORA_GROUP_BOUND__ = true;

      if (!toggle.hasAttribute("aria-expanded")) {
        toggle.setAttribute("aria-expanded", "false");
      }

      toggle.addEventListener("click", (e) => {
        e.preventDefault();

        const isOpen = group.classList.contains("is-open");

        groups.forEach((g) => {
          if (g !== group) {
            g.classList.remove("is-open");

            const t = qs(".menu-group__toggle", g);

            if (t) {
              t.setAttribute("aria-expanded", "false");
            }
          }
        });

        group.classList.toggle("is-open", !isOpen);
        toggle.setAttribute("aria-expanded", !isOpen ? "true" : "false");
      });
    });
  }

  /* --------------------------------------------------------------------------
     [E] 帳戶區標準化
     -------------------------------------------------------------------------- */

  function normalizeMenuAccountBlock() {
    const { sideMenu } = getEls();

    if (!sideMenu) return;

    const nav = qs(".side-menu__nav", sideMenu);

    if (!nav) return;

    const img = qs("#menuaccountimg, #menuaccounting, .menu-accountimg, .menu-accounting", nav);
    const name = qs("#menuaccount, .menu-accounttext, .menu-aaccounttext", nav);

    if (!img || !name) return;

    const wrapNow = img.closest(".menu-account");

    if (wrapNow && name.closest(".menu-account") === wrapNow) return;

    const wrap = document.createElement("div");
    wrap.className = "menu-account";

    nav.insertBefore(wrap, img);

    wrap.appendChild(img);
    wrap.appendChild(name);
  }

  /* --------------------------------------------------------------------------
     [F] 權限入口判斷
     -------------------------------------------------------------------------- */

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

    try {
      return new URL(href, location.href).href;
    } catch {
      return href;
    }
  }

  async function goHref(url) {
    if (window.AuroraBusLogoAnimation?.href) {
      await window.AuroraBusLogoAnimation.href(url);
      return;
    }

    location.href = url;
  }

  async function gateHandler(e) {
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

      await goHref(S().getLoginUrl());
      return;
    }

    const ok =
      (need === "member" && type === "member") ||
      (need === "employee" && type === "employee");

    if (ok) return;

    e.preventDefault();

    alert("您的帳號沒有權限進入此頁面，請確認是否使用正確的入口或聯繫阿偌亞客運客服中心 (03)495-9758");
  }

  function bindGates() {
    const { sideMenu } = getEls();

    if (!sideMenu) return;

    const links = qsa("a[data-feature], a[data-system], a[href]", sideMenu)
      .filter((a) => !!getNeedFromEl(a));

    links.forEach((a) => {
      if (a.__AURORA_GATE_BOUND__) return;

      a.__AURORA_GATE_BOUND__ = true;

      a.addEventListener("click", gateHandler);
    });
  }

  /* --------------------------------------------------------------------------
     [G] 一般導頁 Loading 判斷
     -------------------------------------------------------------------------- */

  function shouldTriggerPageLoadingByUrl(targetUrl) {
    if (!targetUrl) return false;

    const currentUrl = new URL(location.href);

    if (targetUrl.origin !== currentUrl.origin) {
      return true;
    }

    const samePath = targetUrl.pathname === currentUrl.pathname;
    const sameSearch = targetUrl.search === currentUrl.search;
    const onlyHashChanged =
      samePath &&
      sameSearch &&
      targetUrl.hash !== currentUrl.hash;

    if (onlyHashChanged) {
      return false;
    }

    if (targetUrl.href === currentUrl.href) {
      return false;
    }

    return true;
  }

  function isSkippableLink(a, e) {
    const href = a.getAttribute("href");

    if (!href) return true;
    if (href === "#") return true;
    if (href.startsWith("javascript:")) return true;
    if (a.hasAttribute("download")) return true;
    if (a.dataset.auroraNoLoading === "true") return true;
    if (a.target && a.target !== "_self") return true;

    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
      return true;
    }

    return false;
  }

  function bindGlobalLinkPageLoading() {
    if (window.__AURORA_GLOBAL_LINK_LOADING_BOUND__) return;

    window.__AURORA_GLOBAL_LINK_LOADING_BOUND__ = true;

    document.addEventListener("click", async (e) => {
      const a = e.target.closest("a[href]");

      if (!a) return;
      if (e.defaultPrevented) return;
      if (isSkippableLink(a, e)) return;

      let targetUrl;

      try {
        targetUrl = new URL(a.getAttribute("href"), location.href);
      } catch {
        return;
      }

      if (!shouldTriggerPageLoadingByUrl(targetUrl)) {
        return;
      }

      e.preventDefault();

      closeMenu();

      await goHref(targetUrl.href);
    }, false);
  }

  function bindGlobalFormPageLoading() {
    if (window.__AURORA_GLOBAL_FORM_LOADING_BOUND__) return;

    window.__AURORA_GLOBAL_FORM_LOADING_BOUND__ = true;

    document.addEventListener("submit", async (e) => {
      const form = e.target;

      if (!form || String(form.tagName).toLowerCase() !== "form") return;
      if (e.defaultPrevented) return;
      if (form.dataset.auroraNoLoading === "true") return;

      const target = form.getAttribute("target");

      if (target && target !== "_self") return;

      e.preventDefault();

      if (window.AuroraBusLogoAnimation?.start) {
        window.AuroraBusLogoAnimation.markPageLoading?.();
        window.AuroraBusLogoAnimation.start();
        await new Promise((resolve) => setTimeout(resolve, 420));
      }

      HTMLFormElement.prototype.submit.call(form);
    }, false);
  }

  function bindBeforeUnloadPageLoading() {
    if (window.__AURORA_BEFORE_UNLOAD_LOADING_BOUND__) return;

    window.__AURORA_BEFORE_UNLOAD_LOADING_BOUND__ = true;

    window.addEventListener("beforeunload", () => {
      try {
        sessionStorage.setItem("AURORA_PAGE_LOADING", "1");
      } catch {}
    });
  }

  /* --------------------------------------------------------------------------
     [H] 初始化
     -------------------------------------------------------------------------- */

  async function init() {
    try {
      await loadMenuHtml();
    } catch (err) {
      console.error("[AuroraBus Menu] 公用選單載入失敗", err);
      return;
    }

    const { menuBtn, closeBtn, overlay } = getEls();

    normalizeMenuAccountBlock();
    bindGroupToggles();

    if (menuBtn) {
      menuBtn.addEventListener("click", (e) => {
        e.preventDefault();
        openMenu();
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener("click", (e) => {
        e.preventDefault();
        closeMenu();
      });
    }

    if (overlay) {
      overlay.inert = true;

      overlay.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (typeof e.stopImmediatePropagation === "function") {
          e.stopImmediatePropagation();
        }

        closeMenu();
      }, true);
    }

    document.addEventListener("pointerdown", stopOutsideMenuPointerEvent, true);
    document.addEventListener("mousedown", stopOutsideMenuPointerEvent, true);
    document.addEventListener("touchstart", stopOutsideMenuPointerEvent, {
      capture: true,
      passive: false
    });
    document.addEventListener("click", stopOutsideMenuEvent, true);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeMenu();
      }
    });

    bindGates();
    bindGlobalLinkPageLoading();
    bindGlobalFormPageLoading();
    bindBeforeUnloadPageLoading();

    window.addEventListener("AURORA_STATE_CHANGED", () => {
      normalizeMenuAccountBlock();
      bindGroupToggles();
      bindGates();
    });
  }

  window.AuroraBusMenu = {
    openMenu,
    closeMenu
  };

  document.addEventListener("DOMContentLoaded", init);
})();