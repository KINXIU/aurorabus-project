/* ========================================================================== */
/* [A 模組資訊] aurorabusstate.js | 全站狀態：登入狀態 + UI 同步 + 受保護頁守門 */
/* 流程：讀 sessionStorage → 套用 UI → 守門 → 登入 / 登出導頁 */
/* 原則：state 獨立，不歸 menu 管；但 state 自己的導頁需呼叫 Logo Loading */
/* ========================================================================== */

"use strict";

(function () {
  const STORAGE_KEY = "AURORA_BUS_STATE";
  const SCHEMA_VERSION = 4;

  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}

  /* --------------------------------------------------------------------------
     [B] Poison Pill / BFCache 防護
     -------------------------------------------------------------------------- */

  function checkPoisonPill(e) {
    if (sessionStorage.getItem("AURORA_LEAVE") === "1") {
      let isHistory = false;

      if (window.performance && performance.getEntriesByType) {
        const navs = performance.getEntriesByType("navigation");

        if (navs.length > 0 && navs[0].type === "back_forward") {
          isHistory = true;
        }
      }

      if (!isHistory && window.performance && window.performance.navigation) {
        if (window.performance.navigation.type === 2) {
          isHistory = true;
        }
      }

      const isPersisted = e && e.persisted;

      if (isHistory || isPersisted) {
        document.body.innerHTML = "";
        document.body.style.backgroundColor = "white";
        location.replace("https://google.com");
        return true;
      }

      sessionStorage.removeItem("AURORA_LEAVE");
    }

    return false;
  }

  /* --------------------------------------------------------------------------
     [C] URL Helpers
     -------------------------------------------------------------------------- */

  function getProjectRootPath() {
    const rawPath = location.pathname;

    let decodedPath = rawPath;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch {
      decodedPath = rawPath;
    }

    const markers = [
      "/aurorabusPHP(Pro本地版)/",
      "/aurorabusPHP本地版本/",
      "/aurorabus本地端/",
    ];

    for (const marker of markers) {
      const idx = decodedPath.indexOf(marker);

      if (idx !== -1) {
        const rootDecoded = decodedPath.slice(0, idx + marker.length);
        return encodeURI(rootDecoded).replace(/%2F/g, "/");
      }
    }

    const aptsIdx = decodedPath.indexOf("/APTS/");
    if (aptsIdx !== -1) {
      const rootDecoded = decodedPath.slice(0, aptsIdx + 1);
      return encodeURI(rootDecoded).replace(/%2F/g, "/");
    }

    const memberIdx = decodedPath.indexOf("/member/");
    if (memberIdx !== -1) {
      const rootDecoded = decodedPath.slice(0, memberIdx + 1);
      return encodeURI(rootDecoded).replace(/%2F/g, "/");
    }

    const loginIdx = decodedPath.indexOf("/login/");
    if (loginIdx !== -1) {
      const rootDecoded = decodedPath.slice(0, loginIdx + 1);
      return encodeURI(rootDecoded).replace(/%2F/g, "/");
    }

    const m = rawPath.match(/^\/[^\/]+\/?/);
    return m ? m[0] : "/";
  }

  function url(rel) {
    const base = getProjectRootPath();
    const clean = String(rel || "").replace(/^\/+/, "");

    return location.origin + base + clean;
  }

  function getHomeUrl() {
    return url("aurorabus.html");
  }

  function getLoginUrl() {
    return url("login/login.html");
  }

  function qs(sel, root = document) {
    return root.querySelector(sel);
  }

  function getRootPrefix() {
    return document.body?.dataset?.root || "";
  }

  function buildGuestAvatar() {
    return getRootPrefix() + "輔助檔案/account/guest.png";
  }

  function buildLoginAvatar(type, ID) {
    const t = type === "employee" ? "employee" : "member";
    const file = ID ? `${ID}.png` : "null.png";

    return getRootPrefix() + `輔助檔案/account/${t}/${file}`;
  }

  function normalizeAvatarUrl(v) {
    const s = String(v || "").trim();

    if (!s) return "";
    if (/^(https?:)?\/\//i.test(s)) return s;
    if (/^data:/i.test(s)) return s;

    return url(s.replace(/^\/+/, ""));
  }

  async function auroraHref(targetUrl) {
    const target = String(targetUrl || "").trim();

    if (!target) return;

    if (window.AuroraBusLogoAnimation?.href) {
      await window.AuroraBusLogoAnimation.href(target);
      return;
    }

    location.href = target;
  }

  async function auroraReplace(targetUrl) {
    const target = String(targetUrl || "").trim();

    if (!target) return;

    if (window.AuroraBusLogoAnimation?.replace) {
      await window.AuroraBusLogoAnimation.replace(target);
      return;
    }

    location.replace(target);
  }

  /* --------------------------------------------------------------------------
     [D] State
     -------------------------------------------------------------------------- */

  const DEFAULT_STATE = {
    __v: SCHEMA_VERSION,
    auth: {
      isLogin: false,
      type: "guest",
      ID: "",
      name: "訪客",
      purview: "",
      avatarUrl: ""
    },
    profile: {
      membergmail: "",
      birthday: "",
      sex: ""
    }
  };

  function safeParse(json) {
    try {
      return JSON.parse(json);
    } catch {
      return null;
    }
  }

  function cloneDefaultState() {
    return structuredClone(DEFAULT_STATE);
  }

  function readState() {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const obj = raw ? safeParse(raw) : null;

    if (!obj || typeof obj !== "object" || obj.__v !== SCHEMA_VERSION) {
      return cloneDefaultState();
    }

    const st = cloneDefaultState();

    if (obj.auth && typeof obj.auth === "object") {
      st.auth = { ...st.auth, ...obj.auth };
    }

    if (obj.profile && typeof obj.profile === "object") {
      st.profile = { ...st.profile, ...obj.profile };
    }

    st.auth.avatarUrl = normalizeAvatarUrl(st.auth.avatarUrl);

    return st;
  }

  function writeState(next) {
    const st = next && typeof next === "object" ? next : cloneDefaultState();

    st.__v = SCHEMA_VERSION;

    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(st));

    applyUI(st);

    window.dispatchEvent(new CustomEvent("AURORA_STATE_CHANGED", { detail: st }));
  }

  async function writeStateWithLoading(next) {
    if (window.AuroraBusLogoAnimation?.runAction) {
      return await window.AuroraBusLogoAnimation.runAction(async () => {
        writeState(next);
        return readState();
      });
    }

    writeState(next);

    return readState();
  }

  function resetState() {
    writeState(cloneDefaultState());

    try {
      localStorage.setItem("AURORA_LOGOUT", Date.now().toString());
      localStorage.removeItem("AURORA_LOGOUT");
    } catch {}
  }

  function loginAs(data) {
    const st = readState();
    const d = data && typeof data === "object" ? data : {};

    st.auth.isLogin = true;
    st.auth.type = d.type === "employee" ? "employee" : "member";
    st.auth.ID = String(d.ID ?? d.id ?? d.memberID ?? d.employeeID ?? d.account ?? d.user_id ?? "");
    st.auth.name = String(d.name ?? d.membername ?? d.employeename ?? d.user_name ?? d.username ?? "");
    st.auth.purview = String(d.purview || d.PURVIEW || "");
    st.auth.avatarUrl = normalizeAvatarUrl(d.avatarUrl || "");

    if (d.profile && typeof d.profile === "object") {
      st.profile = { ...st.profile, ...d.profile };
    }

    writeState(st);

    try {
      localStorage.setItem("AURORA_PONG", JSON.stringify(st));
      localStorage.removeItem("AURORA_PONG");
    } catch {}

    return st;
  }

  function notifyServerLogout() {
    const endpoint = url("login/login.php");
    const payload = JSON.stringify({ action: "logout" });

    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(endpoint, new Blob([payload], { type: "application/json" }));
        return;
      }
    } catch {}

    try {
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: payload,
        keepalive: true,
        cache: "no-store",
      }).catch(() => {});
    } catch {}
  }

  async function loginAsWithLoading(data) {
    if (window.AuroraBusLogoAnimation?.runAction) {
      return await window.AuroraBusLogoAnimation.runAction(async () => {
        return loginAs(data);
      });
    }

    return loginAs(data);
  }

  function logout(opts) {
    const keep = opts && opts.keepLocation === true;

    notifyServerLogout();
    resetState();

    alert("帳戶已成功登出");

    if (!keep) {
      auroraReplace(getHomeUrl());
    }
  }

  /* --------------------------------------------------------------------------
     [E] UI 同步
     -------------------------------------------------------------------------- */

  function applyUI(st) {
    const state = st || readState();

    const btnLogin = qs("#btnlogin");
    const btnLogout = qs("#btnlogout");

    const img =
      qs("#menuaccountimg") ||
      qs("#menuaccounting") ||
      qs(".menu-accountimg") ||
      qs(".menu-accounting");

    const nameEl =
      qs("#menuaccount") ||
      qs(".menu-accounttext") ||
      qs(".menu-aaccounttext");

    const isLogin = state?.auth?.isLogin === true;
    const type = state?.auth?.type || "guest";
    const ID = String(state?.auth?.ID || "").trim();
    const name = String(state?.auth?.name || "").trim();

    if (btnLogin) {
      btnLogin.style.display = isLogin ? "none" : "";
    }

    if (btnLogout) {
      btnLogout.style.display = isLogin ? "" : "none";
    }

    const memberEntry = qs("#menumemberentry");

    if (memberEntry) {
      if (!isLogin) {
        memberEntry.removeAttribute("href");
        memberEntry.dataset.feature = "locked";
        delete memberEntry.dataset.system;
        memberEntry.setAttribute("aria-label", "請先登入");
        memberEntry.setAttribute("aria-disabled", "true");
        memberEntry.classList.add("is-disabled");
      } else if (type === "employee") {
        memberEntry.href = url("APTS/APTSemployee/APTSemployee.html");
        memberEntry.dataset.feature = "enterpriseSystem";
        memberEntry.dataset.system = "APTS";
        memberEntry.setAttribute("aria-label", "員工中心");
        memberEntry.removeAttribute("aria-disabled");
        memberEntry.classList.remove("is-disabled");
      } else {
        memberEntry.href = url("member/member.html");
        memberEntry.dataset.feature = "memberCenter";
        delete memberEntry.dataset.system;
        memberEntry.setAttribute("aria-label", "會員中心");
        memberEntry.removeAttribute("aria-disabled");
        memberEntry.classList.remove("is-disabled");
      }
    }

    if (nameEl) {
      nameEl.textContent = !isLogin
        ? "訪客"
        : (name || ID || (type === "employee" ? "員工" : "會員"));
    }

    if (img) {
      img.onerror = null;

      if (!isLogin) {
        img.src = buildGuestAvatar();
        img.onerror = () => {
          img.onerror = null;
        };
      } else {
        const primary = state.auth.avatarUrl || buildLoginAvatar(type, ID);
        const fallback = buildLoginAvatar(type, "");

        img.src = primary;
        img.onerror = () => {
          img.onerror = null;
          img.src = fallback;
        };
      }
    }
  }

  /* --------------------------------------------------------------------------
     [F] 守門
     -------------------------------------------------------------------------- */

  function pageNeedAuthByPath(pathname) {
    const p = (pathname || location.pathname).toLowerCase();

    if (p.includes("/apts/")) return { need: "employee" };
    if (p.includes("/ahptts/")) return { need: "member" };
    if (p.includes("/ahpttbi/")) return { need: "member" };

    return { need: null };
  }

  function hasAuth(need, st) {
    if (!need) return true;
    if (!st || !st.auth) return false;
    if (!st.auth.isLogin) return false;

    return st.auth.type === need;
  }

  function guardPage() {
    const need = pageNeedAuthByPath().need;

    if (!need) return;

    const st = readState();

    if (hasAuth(need, st)) return;

    try {
      sessionStorage.setItem("loginRedirect", location.href);
    } catch {}

    auroraReplace(getLoginUrl());
  }

  /* --------------------------------------------------------------------------
     [G] Login / Logout Button
     -------------------------------------------------------------------------- */

  function bindLogin() {
    const btnLogin = qs("#btnlogin");

    if (!btnLogin || btnLogin.__AURORA_LOGIN_BOUND__) return;

    btnLogin.__AURORA_LOGIN_BOUND__ = true;

    btnLogin.addEventListener("click", (e) => {
      if (location.pathname.includes("/login/")) return;

      e.preventDefault();

      try {
        sessionStorage.setItem("loginRedirect", location.href);
      } catch {}

      auroraHref(btnLogin.getAttribute("href") || getLoginUrl());
    });
  }

  function bindLogout() {
    const btnLogout = qs("#btnlogout");

    if (!btnLogout || btnLogout.__AURORA_BOUND__) return;

    btnLogout.__AURORA_BOUND__ = true;

    btnLogout.addEventListener("click", (e) => {
      e.preventDefault();

      logout({ keepLocation: false });
    });
  }

  /* --------------------------------------------------------------------------
     [H] 多分頁同步
     -------------------------------------------------------------------------- */

  window.addEventListener("storage", (e) => {
    if (!e.newValue) return;

    if (e.key === "AURORA_PING") {
      const currentData = sessionStorage.getItem(STORAGE_KEY);

      if (currentData) {
        const st = safeParse(currentData);

        if (st && st.auth && st.auth.isLogin) {
          localStorage.setItem("AURORA_PONG", currentData);
          localStorage.removeItem("AURORA_PONG");
        }
      }
    }

    if (e.key === "AURORA_PONG") {
      const parsed = safeParse(e.newValue);

      if (parsed && parsed.auth && parsed.auth.isLogin) {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
        applyUI(parsed);
        window.dispatchEvent(new CustomEvent("AURORA_STATE_CHANGED", { detail: parsed }));
        guardPage();
      }
    }

    if (e.key === "AURORA_LOGOUT") {
      const st = cloneDefaultState();

      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(st));
      applyUI(st);
      window.dispatchEvent(new CustomEvent("AURORA_STATE_CHANGED", { detail: st }));
      guardPage();
    }
  });

  function requestSync() {
    const st = readState();

    if (!st.auth.isLogin) {
      try {
        localStorage.setItem("AURORA_PING", Date.now().toString());
        localStorage.removeItem("AURORA_PING");
      } catch {}
    }
  }

  /* --------------------------------------------------------------------------
     [I] 對外 API
     -------------------------------------------------------------------------- */

  window.AuroraBusState = {
    url,
    getHomeUrl,
    getLoginUrl,

    getState: readState,
    setState: writeState,
    setStateWithLoading: writeStateWithLoading,

    resetState,

    loginAs,
    loginAsWithLoading,

    logout,

    guardPage,
    hasAuth,

    href: auroraHref,
    replace: auroraReplace
  };

  /* --------------------------------------------------------------------------
     [J] 初始化
     -------------------------------------------------------------------------- */

  window.addEventListener("AURORA_MENU_LOADED", () => {
    applyUI(readState());
    bindLogin();
    bindLogout();
    guardPage();
  });

  document.addEventListener("DOMContentLoaded", (e) => {
    if (checkPoisonPill(e)) return;

    applyUI(readState());
    bindLogin();
    bindLogout();
    guardPage();
    requestSync();
  });

  window.addEventListener("pageshow", (e) => {
    if (checkPoisonPill(e)) return;

    if (e.persisted) {
      window.location.reload();
      return;
    }

    applyUI(readState());
    bindLogin();
    bindLogout();
    guardPage();
    requestSync();
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      guardPage();
    }
  });
})();
