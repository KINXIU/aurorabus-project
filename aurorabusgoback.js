/* ==========================================================================
   aurorabusgoback.js
   規則：
   1) Home：
      - 瀏覽器 Back 一律離站到 Google（replace）
      - 到 Google 後，左鍵不能再回阿偌亞
      - 不允許從 Home 再回第二層頁
   2) Auth（login / loginregister / loginforgetpassword）：
      - Header goback → 回 parent（replace）
      - 瀏覽器 Back → 回 parent（replace）
      - login 內註冊 / 忘記密碼導頁改 replace
   3) 其他第二層頁：
      - Header goback → 一律回 Home（replace）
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
    return p === "login" || p === "loginregister" || p === "loginforgetpassword";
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

  function goHomeReplace() {
    try { sessionStorage.removeItem("loginRedirect"); } catch {}
    location.replace(HOME_URL);
  }

  function goParentReplace() {
    const p = absUrl(rawParentHref());
    if (p) {
      location.replace(p);
    } else {
      goHomeReplace();
    }
  }

  function leaveToGoogleReplace() {
    try {
      if (S()) S().resetState();
    } catch {}
    location.replace(GOOGLE_URL);
  }

  /* ------------------------------------------------------------------------
    Header 左上 goback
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

      goHomeReplace();
      return false;
    }, true);
  }

  document.addEventListener("DOMContentLoaded", bindGobackButton);
  window.addEventListener("AURORA_MENU_LOADED", bindGobackButton);

  /* ------------------------------------------------------------------------
     login 內部導頁（註冊 / 忘記密碼）改 replace，避免 history 疊髒
     ------------------------------------------------------------------------ */
  if (pageName() === "login") {
    const aForgot = document.getElementById("btnForgot");
    const aRegister = document.getElementById("btnRegister");

    const bindReplaceNav = (a) => {
      if (!a) return;
      a.addEventListener("click", (e) => {
        const href = a.getAttribute("href");
        if (!href) return;
        e.preventDefault();
        location.replace(absUrl(href));
      });
    };

    bindReplaceNav(aForgot);
    bindReplaceNav(aRegister);
  }

  /* ------------------------------------------------------------------------
     Home：Back 一律去 Google，且 Google 左鍵回不來本站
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

      // 只要退到首頁 root，就直接 replace 離站
      // 因為是 replace，所以到 google 後，左鍵不能再回本站
      if (st && st.aurora === "home-root") {
        lock = true;
        leaveToGoogleReplace();
      }
    });
  }

  /* ------------------------------------------------------------------------
     Auth：Back 一律回 parent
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