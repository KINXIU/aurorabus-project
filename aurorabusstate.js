/* ========================================================================== */
/* [A 模組資訊] aurorabusstate.js | 全站狀態：登入狀態 + UI 同步 + 受保護頁守門 */
/* 流程：讀 localStorage(含舊key搬移) → 套用到 UI → 守門(AHPTTS/APTS) → 登出回首頁 */
/* 依賴：#btnlogin #btnlogout #menuaccountimg/#menuaccounting #menuaccount */
/* 原則：aurorabus.html 永遠是唯一首頁；不改 HTML 結構 */
/* ========================================================================== */

"use strict";

(function () {
  const STORAGE_KEY = "AURORA_BUS_STATE";
  const SCHEMA_VERSION = 4;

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
  // level1: 輔助檔案/...
  // level2: ../輔助檔案/...
  // level3: ../../輔助檔案/...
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

  // 若 state 內塞的是完整 URL / data URI，保留；否則視為相對路徑(專案 root)
  function normalizeAvatarUrl(v) {
    const s = String(v || "").trim();
    if (!s) return "";
    if (/^(https?:)?\/\//i.test(s)) return s;
    if (/^data:/i.test(s)) return s;
    // 其餘：用專案 root 組
    return url(s.replace(/^\/+/, ""));
  }

  // ---------- State ----------
  const DEFAULT_STATE = {
    __v: SCHEMA_VERSION,
    auth: {
      isLogin: false,
      type: "guest", // guest | member | employee
      ID: "",
      name: "訪客",
      purview: "",
      avatarUrl: ""
    },
    profile: { email: "", birthday: "", sex: "" }
  };

  function safeParse(json) { try { return JSON.parse(json); } catch { return null; } }

  function readState() {
    const raw = localStorage.getItem(STORAGE_KEY);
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
    localStorage.setItem(STORAGE_KEY, JSON.stringify(st));

    applyUI(st);
    window.dispatchEvent(new CustomEvent("AURORA_STATE_CHANGED", { detail: st }));
  }

  function resetState() {
    writeState(structuredClone(DEFAULT_STATE));
  }

  function loginAs(data) {
    const st = readState();
    const d = data && typeof data === "object" ? data : {};

    st.auth.isLogin = true;
    st.auth.type = d.type === "employee" ? "employee" : "member";

    // ✅ 兼容後端欄位命名（目前 login.php 回傳的是 id/name 小寫）
    // 也兼容其他可能命名：ID、memberID、employeeID…
    const pickedId =
      d.ID ?? d.id ?? d.memberID ?? d.employeeID ?? d.account ?? d.user_id ?? "";
    const pickedName =
      d.name ?? d.membername ?? d.employeename ?? d.user_name ?? d.username ?? "";

    st.auth.ID = String(pickedId || "");
    st.auth.name = String(pickedName || "");
    st.auth.purview = String(d.purview || d.PURVIEW || "");

    // 若後端有傳 avatarUrl 就用，否則用你規格組路徑
    const fromApi = normalizeAvatarUrl(d.avatarUrl || "");
    st.auth.avatarUrl = fromApi || "";

    if (d.profile && typeof d.profile === "object") st.profile = { ...st.profile, ...d.profile };

    writeState(st);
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

    // 1) 按鈕顯示切換（避免「全部都顯示」）
    if (btnLogin) btnLogin.style.display = isLogin ? "none" : "";
    if (btnLogout) btnLogout.style.display = isLogin ? "" : "none";

    // 1-1) 帳戶中心連結：依登入身份動態切換（HTML 只留 id，不寫死連結）
    const memberEntry = qs("#menumemberentry");
if (memberEntry) {
  if (!isLogin) {
    // 未登入 → 鎖住，不可點擊、不跳轉
    memberEntry.removeAttribute("href");
    memberEntry.dataset.feature = "locked";
    delete memberEntry.dataset.system;
    memberEntry.setAttribute("aria-label", "請先登入");
    memberEntry.setAttribute("aria-disabled", "true");
    memberEntry.classList.add("is-disabled");
  } else if (type === "employee") {
    // 員工登入 → APTS員工中心
    memberEntry.href = url("APTS/APTSemployee/APTSemployee.html");
    memberEntry.dataset.feature = "enterpriseSystem";
    memberEntry.dataset.system = "APTS";
    memberEntry.setAttribute("aria-label", "員工中心");
    memberEntry.removeAttribute("aria-disabled");
    memberEntry.classList.remove("is-disabled");
  } else {
    // 會員登入 → 會員中心
    memberEntry.href = url("member/member.html");
    memberEntry.dataset.feature = "memberCenter";
    delete memberEntry.dataset.system;
    memberEntry.setAttribute("aria-label", "會員中心");
    memberEntry.removeAttribute("aria-disabled");
    memberEntry.classList.remove("is-disabled");
  }
}

    // 2) 名稱
    if (nameEl) {
      if (!isLogin) nameEl.textContent = "訪客";
      else nameEl.textContent = name || ID || (type === "employee" ? "員工" : "會員");
    }

    // 3) 頭像（依規格 + ✅找不到就回退 null.png）
    if (img) {
      // 先清掉上一輪可能殘留的錯誤處理，避免狀態切換時互相影響
      img.onerror = null;

    if (!isLogin) {
      // 訪客固定 guest.png
      img.src = buildGuestAvatar();

      // 如果連 guest.png 都壞（理論上不該），就不要一直循環觸發
      img.onerror = () => { img.onerror = null; };
  } else {
      // ✅ primary：優先用 state.auth.avatarUrl，否則用 {ID}.png
      const primary = state.auth.avatarUrl || buildLoginAvatar(type, ID);

      // ✅ fallback：同資料夾 null.png（依你規格）
      const fallback = buildLoginAvatar(type, "");

      img.src = primary;

      // 若 primary 載不到（404/路徑錯/未設定），自動改為 null.png
      img.onerror = () => {
        img.onerror = null;      // 防止 null.png 還壞時無限迴圈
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

  // ---------- Bind logout button once ----------
  function bindLogout() {
    const btnLogout = qs("#btnlogout");
    if (!btnLogout || btnLogout.__AURORA_BOUND__) return;
    btnLogout.__AURORA_BOUND__ = true;

    btnLogout.addEventListener("click", (e) => {
      e.preventDefault();
      logout({ keepLocation: false });
    });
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

  // 初次載入：套 UI + 綁定 + 守門
  document.addEventListener("DOMContentLoaded", () => {
    applyUI(readState());
    bindLogout();
    guardPage();
  });

  // 兼容 bfcache / 返回
  window.addEventListener("pageshow", () => {
    applyUI(readState());
    bindLogout();
    guardPage();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) guardPage(); });

})();
 /* ========================================================================== */ // 模組註解-框線