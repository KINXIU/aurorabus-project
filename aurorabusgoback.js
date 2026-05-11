/* ==========================================================================
   aurorabusgoback.js
   模組：全站返回規則
   作用範圍：
   1. Header goback 按鈕
   2. Home 瀏覽器 Back 離站
   3. Auth 頁返回 parent
   4. Login 內部註冊 / 忘記密碼 replace 導頁
   5. AHPTTS 第 1 步瀏覽器 Back 直接回 aurorabus.html

   原則：
   1. goback / state / menu 彼此獨立
   2. goback 自己負責呼叫 Logo Loading
   3. 不透過 menu 代管 goback
   4. AHPTTS 頁面返回 parent 前先標記 internal navigation，避免被流程未完成提示擋住
   5. 第 6～7 步不做 payment history guard，避免瀏覽器上一頁被吃掉
   ========================================================================== */

"use strict";

(function () {
  const S = () => window.AuroraBusState;

  if (!S()) return;

  const HOME_URL = S().getHomeUrl();
  const GOOGLE_URL = "https://google.com";

  function pageName() {
    return String(document.body?.dataset?.page || "").toLowerCase();
  }

  function isHome() {
    return pageName() === "home";
  }

  function isAuth() {
    const p = pageName();

    return (
      p === "login" ||
      p === "loginregister" ||
      p === "loginforgetpassword"
    );
  }

  function isAHPTTSPage() {
    const body = document.body;

    if (!body) return false;

    if (location.pathname.toLowerCase().includes("/ahptts/")) {
      return true;
    }

    return Array.from(body.classList || []).some((cls) => {
      return String(cls || "").startsWith("AHPTTS");
    });
  }

  function isAHPTTSRootPage() {
    const body = document.body;
    const path = location.pathname.toLowerCase();
    const page = pageName();

    return (
      path.endsWith("/ahptts/ahptts.html") ||
      path.endsWith("/ahptts.html") ||
      page === "ahptts" ||
      body?.classList?.contains("AHPTTSpage")
    );
  }

  function markAHPTTSInternalNavigation() {
    if (!isAHPTTSPage()) return;

    try {
      window.AHPTTSstate?.setInternalNavigation?.(true, 8000);
    } catch {}
  }

  function rawParentHref() {
    return (
      document.body?.dataset?.parentHref ||
      document.body?.getAttribute("data-parent-href") ||
      ""
    );
  }

  function absUrl(href) {
    const p = String(href || "").trim();

    if (!p) return "";

    try {
      return new URL(p, location.href).href;
    } catch {
      return p;
    }
  }

  async function auroraReplace(url) {
    const target = String(url || "").trim();

    if (!target) return;

    markAHPTTSInternalNavigation();

    if (window.AuroraBusLogoAnimation?.replace) {
      await window.AuroraBusLogoAnimation.replace(target);
      return;
    }

    location.replace(target);
  }

  function goHomeReplace() {
    try {
      sessionStorage.removeItem("loginRedirect");
    } catch {}

    auroraReplace(HOME_URL);
  }

  function goParentReplace() {
    const p = absUrl(rawParentHref());

    if (p) {
      auroraReplace(p);
    } else {
      goHomeReplace();
    }
  }

  function leaveToGoogleReplace() {
    try {
      S().resetState?.();
    } catch {}

    try {
      sessionStorage.setItem("AURORA_LEAVE", "1");
    } catch {}

    auroraReplace(GOOGLE_URL);
  }

  /* ------------------------------------------------------------------------
     [A] Header 左上 goback
     ------------------------------------------------------------------------ */

  function bindGobackButton() {
    const gobackBtn = document.querySelector(
      "#goback, #gobackBtn, .goback-btn, [data-action='goback']"
    );

    if (!gobackBtn || gobackBtn.__AURORA_GOBACK_BOUND__) return;

    gobackBtn.__AURORA_GOBACK_BOUND__ = true;

    gobackBtn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      const tag = String(gobackBtn.tagName || "").toLowerCase();

      if (tag === "a") {
        gobackBtn.removeAttribute("href");
      }

      gobackBtn.removeAttribute("onclick");
      markAHPTTSInternalNavigation();

      if (isAuth()) {
        goParentReplace();
        return false;
      }

      if (isHome()) {
        leaveToGoogleReplace();
        return false;
      }

      const parent = absUrl(rawParentHref());

      if (parent) {
        auroraReplace(parent);
      } else {
        goHomeReplace();
      }

      return false;
    }, true);
  }

  document.addEventListener("DOMContentLoaded", bindGobackButton);
  window.addEventListener("AURORA_MENU_LOADED", bindGobackButton);

  /* ------------------------------------------------------------------------
     [B] Login 內部導頁：註冊 / 忘記密碼
     ------------------------------------------------------------------------ */

  function bindLoginInnerReplaceNav() {
    if (pageName() !== "login") return;

    const aForgot = document.getElementById("btnForgot");
    const aRegister = document.getElementById("btnRegister");

    const bindReplaceNav = (a) => {
      if (!a || a.__AURORA_AUTH_REPLACE_BOUND__) return;

      a.__AURORA_AUTH_REPLACE_BOUND__ = true;

      a.addEventListener("click", (e) => {
        const href = a.getAttribute("href");

        if (!href) return;

        e.preventDefault();
        auroraReplace(absUrl(href));
      });
    };

    bindReplaceNav(aForgot);
    bindReplaceNav(aRegister);
  }

  document.addEventListener("DOMContentLoaded", bindLoginInnerReplaceNav);

  /* ------------------------------------------------------------------------
     [C] Home：Back 一律去 Google
     ------------------------------------------------------------------------ */

  if (isHome()) {
    let lock = false;

    const installHomeGuard = () => {
      try {
        history.replaceState(
          { aurora: "home-root", t: Date.now() },
          "",
          location.href
        );

        history.pushState(
          { aurora: "home-guard", t: Date.now() },
          "",
          location.href
        );
      } catch {}
    };

    document.addEventListener("DOMContentLoaded", installHomeGuard);

    window.addEventListener("pageshow", () => {
      lock = false;
      installHomeGuard();
    });

    window.addEventListener("popstate", () => {
      if (lock) return;

      const st = history.state || null;

      if (st && st.aurora === "home-root") {
        lock = true;
        leaveToGoogleReplace();
      }
    });
  }

  /* ------------------------------------------------------------------------
     [D] Auth：Back 一律回 parent
     ------------------------------------------------------------------------ */

  if (isAuth()) {
    let lock = false;

    const installAuthGuard = () => {
      try {
        const st = history.state || null;

        if (st && st.aurora === "auth-guard") return;

        history.replaceState(
          { aurora: "auth-root", t: Date.now() },
          "",
          location.href
        );

        history.pushState(
          { aurora: "auth-guard", t: Date.now() },
          "",
          location.href
        );
      } catch {}
    };

    document.addEventListener("DOMContentLoaded", installAuthGuard);

    window.addEventListener("pageshow", () => {
      lock = false;
      installAuthGuard();
    });

    window.addEventListener("popstate", () => {
      if (lock) return;

      const st = history.state || null;

      if (st && st.aurora === "auth-root") {
        lock = true;
        goParentReplace();
      }
    });
  }

  /* ------------------------------------------------------------------------
     [E] AHPTTS 第 1 步：瀏覽器 Back 直接回 aurorabus.html
     ------------------------------------------------------------------------
     情境：
     - 第 7 步 replace 回 AHPTTS.html
     - history 內可能仍殘留舊訂單第 3～5 步
     - 使用者在 AHPTTS.html 按瀏覽器上一頁時，不回舊流程
     - 直接回 aurorabus.html
     ------------------------------------------------------------------------ */

  if (isAHPTTSRootPage()) {
    let lock = false;

    const installAHPTTSRootGuard = () => {
      try {
        const st = history.state || null;

        if (st && st.aurora === "ahptts-root-guard") return;

        history.replaceState(
          { aurora: "ahptts-root-base", t: Date.now() },
          "",
          location.href
        );

        history.pushState(
          { aurora: "ahptts-root-guard", t: Date.now() },
          "",
          location.href
        );
      } catch {}
    };

    document.addEventListener("DOMContentLoaded", installAHPTTSRootGuard);

    window.addEventListener("pageshow", () => {
      lock = false;
      installAHPTTSRootGuard();
    });

    window.addEventListener("popstate", () => {
      if (lock) return;

      const st = history.state || null;

      if (st && st.aurora === "ahptts-root-base") {
        lock = true;

        try {
          window.AHPTTSstate?.setInternalNavigation?.(true, 8000);
        } catch {}

        goHomeReplace();
      }
    });
  }
})();