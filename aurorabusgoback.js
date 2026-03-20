/* ==========================================================================
   aurorabusgoback.js（終極防護版）
   Home：
      - Back 一律去 Google (離開前強制登出並清除畫面，投下毒藥)
   Auth：
      - header goback 回 parent (replace)
      - login 的註冊/忘記密碼改 replace（避免 history 堆疊）
      - 瀏覽器 Back 攔截一次 → 回 parent
   其他頁：
      - header goback 一律回 Home (replace)
   ========================================================================== */

"use strict";

(function () {
  const S = () => window.AuroraBusState;
  if (!S()) return;

  const HOME_URL = S().getHomeUrl();
  const GOOGLE_URL = "https://google.com";

  const gobackBtn = document.querySelector(
    "#goback, #gobackBtn, .goback-btn, [data-action='goback']"
  );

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
    if (p) location.replace(p);
    else goHomeReplace();
  }

  // 1) Header 左上 goback
  if (gobackBtn) {
    gobackBtn.addEventListener("click", function (e) {
      e.preventDefault();
      if (isAuth()) goParentReplace();
      else goHomeReplace();
    });
  }

  // 2) login 內部導頁改 replace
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

  // 3) Home：Back 攔截與毀屍滅跡
  if (isHome()) {
    let lock = false;

    const installHomeGuard = () => {
      try {
        history.replaceState({ aurora: "home-root" }, "", location.href);
        history.pushState({ aurora: "home-guard", t: Date.now() }, "", location.href);
      } catch {}
    };

    const goGoogle = () => {
      // 1. 投下毒藥，標記此 Tab 已經徹底離開阿偌亞客運
      sessionStorage.setItem("AURORA_LEAVE", "1");
        
      // 2. 徹底登出，清除所有登入資料 (sessionStorage)
      if (S()) S().resetState();
      
      // 3. 把畫面瞬間變白，防止 BFCache 截圖殘留
      document.body.innerHTML = "";
      document.body.style.backgroundColor = "white";
      
      // 4. 覆蓋歷史紀錄跳轉
      location.replace(GOOGLE_URL);
    };

    document.addEventListener("DOMContentLoaded", installHomeGuard);
    window.addEventListener("pageshow", function (e) {
      lock = false;
      installHomeGuard();
    });

    window.addEventListener("popstate", function () {
      if (lock) return;
      const st = history.state || null;
      if (st && st.aurora === "home-root") {
        lock = true;
        goGoogle();
      }
    });
  }

  // 4) Auth：瀏覽器 Back 攔截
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
    window.addEventListener("pageshow", function (e) {
      lock = false;
      installAuthGuard();
    });

    window.addEventListener("popstate", function () {
      if (lock) return;
      const st = history.state || null;
      if (st && st.aurora === "auth-root") {
        lock = true;
        goParentReplace();
      }
    });
  }
})();