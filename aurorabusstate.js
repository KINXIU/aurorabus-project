/* ========================================================================== */
/* [A 模組資訊] aurorabusstate.js | 全站狀態：登入狀態 + UI 同步 + 受保護頁守門 */
/* 流程：讀 sessionStorage → 套用到 UI → 守門(AHPTTS/APTS) → 登出回首頁 */
/* 依賴：#btnlogin #btnlogout #menuaccountimg/#menuaccounting #menuaccount */
/* 特性：關閉網頁即自動登出；支援右鍵開新分頁狀態同步；支援多分頁同步登出，原頁保持登入記憶 */
/* 原則：aurorabus.html 永遠是唯一首頁；不改 HTML 結構 */
/* ========================================================================== */

"use strict";

(function () {
  const STORAGE_KEY = "AURORA_BUS_STATE";
  const SCHEMA_VERSION = 4;

  // 清除過去可能殘留的舊資料
  try { localStorage.removeItem(STORAGE_KEY); } catch(e) {}

  // ---------- URL helpers ----------
  function getProjectRootPath() {
    const p = location.pathname;
    const idx = p.indexOf("/aurorabusPHP/");
    if (idx !== -1) return p.slice(0, idx + "/aurorabusPHP/".length);
    const m = p.match(/^\/[^\/]+\/?/);
    return m ? m[0] : "/";
  }
  function url(rel) {
    const base = getProjectRootPath();
    const clean = String(rel || "").replace(/^\/+/, "");
    return location.origin + base + clean;
  }
  function getHomeUrl() { return url("aurorabus.html"); }
  function getLoginUrl() { return url("login/login.html"); }

  // ---------- DOM helpers ----------
  function qs(sel, root = document) { return root.querySelector(sel); }

  // ---------- Avatar path rules  ----------
  function getLevelPrefix() {
    const lv = parseInt(document.body?.dataset?.level || "1", 10);
    if (!Number.isFinite(lv) || lv <= 1) return "";
    return "../".repeat(lv - 1);
  }

  function buildGuestAvatar() {
    const prefix = getLevelPrefix();
    return prefix + "輔助檔案/account/guest.png";
  }

  function buildLoginAvatar(type, ID) {
    const prefix = getLevelPrefix();
    const t = type === "employee" ? "employee" : "member";
    const file = ID ? `${ID}.png` : "null.png";
    return prefix + `輔助檔案/account/${t}/${file}`;
  }

  function normalizeAvatarUrl(v) {
    const s = String(v || "").trim();
    if (!s) return "";
    if (/^(https?:)?\/\//i.test(s)) return s;
    if (/^data:/i.test(s)) return s;
    return url(s.replace(/^\/+/, ""));
  }

  // ---------- State ----------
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
    profile: { email: "", birthday: "", sex: "" }
  };

  function safeParse(json) { try { return JSON.parse(json); } catch { return null; } }

  function readState() {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const obj = raw ? safeParse(raw) : null;
    if (!obj || typeof obj !== "object") return structuredClone(DEFAULT_STATE);
    if (obj.__v !== SCHEMA_VERSION) return structuredClone(DEFAULT_STATE);

    const st = structuredClone(DEFAULT_STATE);
    if (obj.auth && typeof obj.auth === "object") st.auth = { ...st.auth, ...obj.auth };
    if (obj.profile && typeof obj.profile === "object") st.profile = { ...st.profile, ...obj.profile };

    st.auth.avatarUrl = normalizeAvatarUrl(st.auth.avatarUrl);
    return st;
  }

  function writeState(next) {
    const st = next && typeof next === "object" ? next : structuredClone(DEFAULT_STATE);
    st.__v = SCHEMA_VERSION;
    
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(st));

    applyUI(st);
    window.dispatchEvent(new CustomEvent("AURORA_STATE_CHANGED", { detail: st }));
  }

  function resetState() {
    writeState(structuredClone(DEFAULT_STATE));
    
    // 登出時：廣播給所有分頁
    try {
      localStorage.setItem('AURORA_LOGOUT', Date.now().toString());
      localStorage.removeItem('AURORA_LOGOUT');
    } catch(e) {}
  }

  function loginAs(data) {
    const st = readState();
    const d = data && typeof data === "object" ? data : {};

    st.auth.isLogin = true;
    st.auth.type = d.type === "employee" ? "employee" : "member";

    const pickedId = d.ID ?? d.id ?? d.memberID ?? d.employeeID ?? d.account ?? d.user_id ?? "";
    const pickedName = d.name ?? d.membername ?? d.employeename ?? d.user_name ?? d.username ?? "";

    st.auth.ID = String(pickedId || "");
    st.auth.name = String(pickedName || "");
    st.auth.purview = String(d.purview || d.PURVIEW || "");
    st.auth.avatarUrl = normalizeAvatarUrl(d.avatarUrl || "");

    if (d.profile && typeof d.profile === "object") st.profile = { ...st.profile, ...d.profile };

    writeState(st);
    
    // 登入時：主動廣播最新狀態給其他可能開著的訪客分頁
    try {
      localStorage.setItem('AURORA_PONG', JSON.stringify(st));
      localStorage.removeItem('AURORA_PONG');
    } catch(e) {}

    return st;
  }

  function logout(opts) {
    const keep = opts && opts.keepLocation === true;
    resetState();

    alert("帳戶已成功登出");

    if (!keep) location.replace(getHomeUrl());
  }

  // ---------- UI Sync ----------
  function applyUI(st) {
    const state = st || readState();

    const btnLogin = qs("#btnlogin");
    const btnLogout = qs("#btnlogout");
    const img = qs("#menuaccountimg") || qs("#menuaccounting") || qs(".menu-accountimg") || qs(".menu-accounting");
    const nameEl = qs("#menuaccount") || qs(".menu-accounttext") || qs(".menu-aaccounttext");

    const isLogin = state?.auth?.isLogin === true;
    const type = state?.auth?.type || "guest";
    const ID = String(state?.auth?.ID || "").trim();
    const name = String(state?.auth?.name || "").trim();

    if (btnLogin) btnLogin.style.display = isLogin ? "none" : "";
    if (btnLogout) btnLogout.style.display = isLogin ? "" : "none";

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
      if (!isLogin) nameEl.textContent = "訪客";
      else nameEl.textContent = name || ID || (type === "employee" ? "員工" : "會員");
    }

    if (img) {
      img.onerror = null;

      if (!isLogin) {
        img.src = buildGuestAvatar();
        img.onerror = () => { img.onerror = null; };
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

  // ---------- Guards ----------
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

    try { sessionStorage.setItem("loginRedirect", location.href); } catch {}
    location.replace(getLoginUrl());
  }

  // ---------- Bind Login Button ----------
  function bindLogin() {
    const btnLogin = qs("#btnlogin");
    if (!btnLogin || btnLogin.__AURORA_LOGIN_BOUND__) return;
    btnLogin.__AURORA_LOGIN_BOUND__ = true;

    btnLogin.addEventListener("click", (e) => {
      // 避免如果已經在登入頁面還覆蓋掉舊的 redirect 紀錄
      if (location.pathname.includes("/login/")) return;

      e.preventDefault();
      try {
        // 點擊「登入/註冊」時，把當前頁面的網址存起來
        sessionStorage.setItem("loginRedirect", location.href);
      } catch (err) {}
      
      // 導向登入頁
      location.href = btnLogin.getAttribute("href") || getLoginUrl();
    });
  }

  // ---------- Bind Logout Button ----------
  function bindLogout() {
    const btnLogout = qs("#btnlogout");
    if (!btnLogout || btnLogout.__AURORA_BOUND__) return;
    btnLogout.__AURORA_BOUND__ = true;

    btnLogout.addEventListener("click", (e) => {
      e.preventDefault();
      logout({ keepLocation: false });
    });
  }

  // ---------- 跨分頁狀態同步邏輯 (Ping-Pong 機制) ----------
  window.addEventListener('storage', (e) => {
    if (!e.newValue) return;

    // 1. 收到 PING：如果我是已登入的舊分頁，就把狀態丟出去 (PONG)
    if (e.key === 'AURORA_PING') {
      const currentData = sessionStorage.getItem(STORAGE_KEY);
      if (currentData) {
        const st = safeParse(currentData);
        if (st && st.auth && st.auth.isLogin) {
          localStorage.setItem('AURORA_PONG', currentData);
          localStorage.removeItem('AURORA_PONG');
        }
      }
    }

    // 2. 收到 PONG：新分頁收到資料，立刻寫入並同步畫面
    if (e.key === 'AURORA_PONG') {
      const parsed = safeParse(e.newValue);
      if (parsed && parsed.auth && parsed.auth.isLogin) {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
        applyUI(parsed);
        window.dispatchEvent(new CustomEvent("AURORA_STATE_CHANGED", { detail: parsed }));
        guardPage();
      }
    }

    // 3. 收到 LOGOUT：其他分頁點擊了登出
    if (e.key === 'AURORA_LOGOUT') {
      const st = structuredClone(DEFAULT_STATE);
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(st));
      applyUI(st);
      window.dispatchEvent(new CustomEvent("AURORA_STATE_CHANGED", { detail: st }));
      guardPage();
    }
  });

  // 發送索取資料的 PING 請求
  function requestSync() {
    const st = readState();
    if (!st.auth.isLogin) {
      try {
        localStorage.setItem('AURORA_PING', Date.now().toString());
        localStorage.removeItem('AURORA_PING');
      } catch(e) {}
    }
  }

  // ---------- Public API ----------
  window.AuroraBusState = {
    url,
    getHomeUrl,
    getLoginUrl,
    getState: readState,
    setState: writeState,
    resetState,
    loginAs,
    logout,
    guardPage,
    hasAuth
  };

  document.addEventListener("DOMContentLoaded", () => {
    applyUI(readState());
    bindLogin();
    bindLogout();
    guardPage();
    requestSync();
  });

  window.addEventListener("pageshow", () => {
    applyUI(readState());
    bindLogin();
    bindLogout();
    guardPage();
    requestSync();
  });
  
  document.addEventListener("visibilitychange", () => { 
    if (!document.hidden) guardPage(); 
  });

})();
/* ========================================================================== */