/* ==========================================================================
   aurorabusgoback.js
   模組：全站返回規則
   作用範圍：
   1. Header goback 按鈕
   2. Home 瀏覽器 Back 離站
   3. Auth 頁返回 parent
   4. Login 內部註冊 / 忘記密碼 replace 導頁
   原則：
   1. goback / state / menu 彼此獨立
   2. goback 自己負責呼叫 Logo Loading
   3. 不透過 menu 代管 goback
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

    return p === "login" ||
      p === "loginregister" ||
      p === "loginforgetpassword";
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
      if (S()) {
        S().resetState();
      }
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
        history.replaceState({ aurora: "home-root" }, "", location.href);
        history.pushState({ aurora: "home-guard", t: Date.now() }, "", location.href);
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

        history.replaceState({ aurora: "auth-root" }, "", location.href);
        history.pushState({ aurora: "auth-guard" }, "", location.href);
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
})();