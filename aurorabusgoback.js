/* ==========================================================================
   aurorabusgoback.js（完整重寫｜終版）
   ✅ Home：
      - Back 一律去 Google
      - 回 Home 後 Forward 鎖住（不能 forward 回 Google）
   ✅ Auth：
      - header goback 回 parent (replace)
      - login 的註冊/忘記密碼改 replace（避免 history 堆疊）
      - 瀏覽器 Back 攔截一次 → 回 parent（避免輪迴）
   ✅ 其他頁：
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

  /* ----------------------------------------------------------
     1) Header 左上 goback（自製左箭頭）
        - Auth：回 parent
        - 其他：回 Home
  ---------------------------------------------------------- */
  if (gobackBtn) {
    gobackBtn.addEventListener("click", function (e) {
      e.preventDefault();
      if (isAuth()) goParentReplace();
      else goHomeReplace();
    });
  }

  /* ----------------------------------------------------------
     2) login 內部導頁：註冊/忘記密碼改 replace（避免 history 堆疊）
  ---------------------------------------------------------- */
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

  /* ----------------------------------------------------------
     3) Home：Back 一律去 Google；回 Home 後 Forward 永遠鎖住
        核心：永遠維持兩層同 URL 狀態
          - home-root
          - home-guard（最上層）
        使用者按 Back：
          - 先回 home-root（同頁）→ popstate → 立刻跳 Google
        使用者從 Google Back 回 Home：
          - pageshow 觸發 → 立刻 push 新 guard（清掉 forward stack）
  ---------------------------------------------------------- */
  if (isHome()) {
    let lock = false;

    const installHomeGuard = () => {
      try {
        // ✅ 不管回來時在哪個 state，都重新建立 root + guard
        // pushState 會清掉 forward stack → 右鍵 forward 就鎖住了
        history.replaceState({ aurora: "home-root" }, "", location.href);
        history.pushState({ aurora: "home-guard", t: Date.now() }, "", location.href);
      } catch {
        // ignore
      }
    };

    const goGoogle = () => {
      // 用 href（不是 replace），讓 Google back 還能回 Home
      location.href = GOOGLE_URL;
    };

    // 進 Home 或從其他頁 back 回 Home（bfcache）都保證 guard 存在
    document.addEventListener("DOMContentLoaded", installHomeGuard);
    window.addEventListener("pageshow", installHomeGuard);

    window.addEventListener("popstate", function () {
      if (lock) return;

      const st = history.state || null;

      // ✅ 使用者按 Back：回到 home-root → 立刻去 Google
      if (st && st.aurora === "home-root") {
        lock = true;
        goGoogle();
      }
    });
  }

  /* ----------------------------------------------------------
     4) Auth：瀏覽器 Back 攔一次 → 回 parent（避免回受保護頁輪迴）
        作法：在 Auth 頁面建立兩層同頁狀態
          - auth-root
          - auth-guard
        Back 會先回 auth-root（同頁 popstate）→ replace 回 parent
  ---------------------------------------------------------- */
  if (isAuth()) {
    let lock = false;

    const installAuthGuard = () => {
      try {
        const st = history.state || null;
        if (st && st.aurora === "auth-guard") return;

        history.replaceState({ aurora: "auth-root" }, "", location.href);
        history.pushState({ aurora: "auth-guard" }, "", location.href);
      } catch {
        // ignore
      }
    };

    document.addEventListener("DOMContentLoaded", installAuthGuard);
    window.addEventListener("pageshow", installAuthGuard);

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