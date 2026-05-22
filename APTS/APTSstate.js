(function () {
  "use strict";

  if (window.__AURORA_APTS_STATE_INIT__) return;
  window.__AURORA_APTS_STATE_INIT__ = true;

  const STORAGE_KEY = "AURORA_BUS_STATE";
  const ENTRY_SELECTOR = ".APTS-entry-btn";
  const DISABLED_CLASS = "apts-entry-disabled";
  const MESSAGE_CLASS = "apts-permission-message";
  const DENIED_MESSAGE = "您沒有權限使用此模組";
  const POWER_ALLOW_LIST = ["A", "B", "C"];
  const DEBUG = false;

  const APTS_BASE_URL = getAptsBaseUrl();
  const POWER_API = new URL("APTSpower.php", APTS_BASE_URL).href;
  const MODULE_CONFIG = new URL("APTSAEP.json", APTS_BASE_URL).href;

  function debugLog(...args) {
    if (DEBUG) console.log("[APTSstate]", ...args);
  }

  function normalizePower(value) {
    return String(value || "").trim().toUpperCase();
  }

  function safeParseJson(text) {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  function getCurrentScriptUrl() {
    if (document.currentScript && document.currentScript.src) {
      return document.currentScript.src;
    }

    const scripts = Array.from(document.scripts || []);
    const script = scripts.reverse().find((item) => /APTSstate\.js(?:\?|$)/i.test(item.src || ""));
    return script ? script.src : "";
  }

  function getAptsBaseUrl() {
    const path = location.pathname.replace(/\\/g, "/");
    const marker = "/APTS/";
    const idx = path.indexOf(marker);

    if (idx !== -1) {
      return location.origin + path.slice(0, idx + marker.length);
    }

    const scriptUrl = getCurrentScriptUrl();
    if (scriptUrl) {
      return new URL("./", scriptUrl).href;
    }

    return new URL("./", location.href).href;
  }

  function readAuroraState() {
    if (window.AuroraBusState && typeof window.AuroraBusState.getState === "function") {
      try {
        return window.AuroraBusState.getState();
      } catch {}
    }

    try {
      return safeParseJson(sessionStorage.getItem(STORAGE_KEY)) || {};
    } catch {
      return {};
    }
  }

  function getEmployeeID(state) {
    const auth = state && state.auth ? state.auth : {};
    const profile = state && state.profile ? state.profile : {};

    return String(
      auth.ID ||
      auth.employeeID ||
      auth.employeeId ||
      auth.id ||
      auth.account ||
      auth.user_id ||
      profile.employeeID ||
      profile.employeeId ||
      profile.ID ||
      profile.id ||
      ""
    ).trim();
  }

  function isEmployeeLogin(state) {
    const auth = state && state.auth ? state.auth : {};
    return auth.isLogin === true && String(auth.type || "").toLowerCase() === "employee";
  }

  function getLoginUrl() {
    if (window.AuroraBusState && typeof window.AuroraBusState.getLoginUrl === "function") {
      try {
        return window.AuroraBusState.getLoginUrl();
      } catch {}
    }

    const rootUrl = APTS_BASE_URL.replace(/APTS\/?$/i, "");
    return new URL("login/login.html", rootUrl).href;
  }

  function rememberRedirect() {
    try {
      sessionStorage.setItem("loginRedirect", location.href);
    } catch {}
  }

  function redirectToLogin() {
    rememberRedirect();

    if (window.AuroraBusState && typeof window.AuroraBusState.replace === "function") {
      window.AuroraBusState.replace(getLoginUrl());
      return;
    }

    location.replace(getLoginUrl());
  }

  function allEntries() {
    return Array.from(document.querySelectorAll(ENTRY_SELECTOR));
  }

  function ensureOriginalHref(entry) {
    if (!entry.dataset.aptsOriginalHref && entry.getAttribute("href")) {
      entry.dataset.aptsOriginalHref = entry.getAttribute("href");
    }
  }

  function setEntryDisabled(entry, reason) {
    ensureOriginalHref(entry);
    entry.classList.add(DISABLED_CLASS);
    entry.setAttribute("aria-disabled", "true");
    entry.dataset.aptsDeniedReason = reason || DENIED_MESSAGE;
    entry.title = reason || DENIED_MESSAGE;
    entry.removeAttribute("href");
  }

  function setEntryEnabled(entry, moduleInfo) {
    ensureOriginalHref(entry);
    entry.classList.remove(DISABLED_CLASS);
    entry.removeAttribute("aria-disabled");
    entry.removeAttribute("title");
    delete entry.dataset.aptsDeniedReason;

    const href = entry.dataset.aptsOriginalHref || (moduleInfo && moduleInfo.href) || "";
    if (href) entry.setAttribute("href", href);
  }

  function disableAllEntries(reason) {
    allEntries().forEach((entry) => setEntryDisabled(entry, reason));
  }

  function clearPermissionMessage() {
    const message = document.querySelector("." + MESSAGE_CLASS);
    if (message) message.remove();
  }

  function showPermissionMessage(text, isError) {
    if (!text) {
      clearPermissionMessage();
      return;
    }

    let message = document.querySelector("." + MESSAGE_CLASS);
    if (!message) {
      message = document.createElement("div");
      message.className = MESSAGE_CLASS;

      const panel = document.querySelector(".APTS-panel") || document.querySelector(".APTS-section") || document.body;
      const entryWrap = panel.querySelector ? panel.querySelector(".APTS-entry-wrap") : null;
      panel.insertBefore(message, entryWrap || panel.firstChild);
    }

    message.textContent = text;
    message.classList.toggle("is-error", Boolean(isError));
  }

  async function fetchJson(url, options) {
    const response = await fetch(url, {
      cache: "no-store",
      credentials: "same-origin",
      ...options,
    });

    const text = await response.text();
    const json = safeParseJson(text);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}：${text.slice(0, 120)}`);
    }

    if (!json) {
      throw new Error(`回傳格式不是 JSON：${text.slice(0, 120)}`);
    }

    return json;
  }

  async function fetchEmployeePower(employeeID) {
    return fetchJson(POWER_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Accept": "application/json",
      },
      body: JSON.stringify({ employeeID }),
    });
  }

  async function fetchModuleConfig() {
    return fetchJson(MODULE_CONFIG, {
      headers: {
        "Accept": "application/json",
      },
    });
  }

  function normalizeHref(value) {
    const raw = String(value || "").trim().replace(/\\/g, "/");
    if (!raw) return "";

    try {
      const absolute = new URL(raw, APTS_BASE_URL).href;
      return absolute.replace(/[#?].*$/, "").toLowerCase();
    } catch {
      return raw.replace(/^\.\//, "").replace(/[#?].*$/, "").toLowerCase();
    }
  }

  function buildModuleMap(config) {
    const map = new Map();
    const hrefMap = new Map();
    const modules = config && Array.isArray(config.modules) ? config.modules : [];

    modules.forEach((moduleInfo) => {
      if (!moduleInfo || typeof moduleInfo !== "object") return;

      const key = String(moduleInfo.key || "").trim();
      if (key) map.set(key, moduleInfo);

      const href = normalizeHref(moduleInfo.href);
      if (href) hrefMap.set(href, moduleInfo);
    });

    return { map, hrefMap };
  }

  function allowedPowers(moduleInfo) {
    if (Array.isArray(moduleInfo.allowedPowers)) {
      return moduleInfo.allowedPowers.map(normalizePower).filter(Boolean);
    }

    if (moduleInfo.requiredPower) {
      return [normalizePower(moduleInfo.requiredPower)];
    }

    return [];
  }

  function findModuleInfo(entry, maps) {
    const key = String(entry.dataset.aptsModule || "").trim();
    if (key && maps.map.has(key)) return maps.map.get(key);

    const href = normalizeHref(entry.dataset.aptsOriginalHref || entry.getAttribute("href"));
    return maps.hrefMap.get(href) || null;
  }

  function applyModulePermissions(config, employeePower) {
    const maps = buildModuleMap(config);

    allEntries().forEach((entry) => {
      ensureOriginalHref(entry);
      const moduleInfo = findModuleInfo(entry, maps);

      if (!moduleInfo) {
        setEntryDisabled(entry, "此模組尚未設定後台權限");
        return;
      }

      const powers = allowedPowers(moduleInfo);
      if (powers.includes(employeePower)) {
        setEntryEnabled(entry, moduleInfo);
      } else {
        setEntryDisabled(entry, DENIED_MESSAGE);
      }
    });

    clearPermissionMessage();
  }

  function bindDeniedClick() {
    if (document.__AURORA_APTS_DENIED_CLICK_BOUND__) return;
    document.__AURORA_APTS_DENIED_CLICK_BOUND__ = true;

    document.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : event.target?.parentElement;
      const entry = target ? target.closest(ENTRY_SELECTOR) : null;
      if (!entry || !entry.classList.contains(DISABLED_CLASS)) return;

      event.preventDefault();
      event.stopPropagation();
      alert(entry.dataset.aptsDeniedReason || DENIED_MESSAGE);
    }, true);
  }

  async function initAptsState() {
    bindDeniedClick();
    disableAllEntries("正在檢查後台權限");

    const state = readAuroraState();
    const employeeID = getEmployeeID(state);

    debugLog("state.auth", state && state.auth ? state.auth : null);
    debugLog("employeeID", employeeID);
    debugLog("POWER_API", POWER_API);
    debugLog("MODULE_CONFIG", MODULE_CONFIG);

    if (!isEmployeeLogin(state)) {
      showPermissionMessage("非員工帳號不得進入後台系統", true);
      window.setTimeout(redirectToLogin, 500);
      return;
    }

    if (!employeeID) {
      showPermissionMessage("無法取得員工 ID，已停用所有入口", true);
      window.setTimeout(redirectToLogin, 900);
      return;
    }

    let powerResult;
    try {
      powerResult = await fetchEmployeePower(employeeID);
      debugLog("powerResult", powerResult);
    } catch (error) {
      console.error("APTS employee power fetch failed:", error);
      showPermissionMessage("後台權限查詢失敗，已停用所有入口", true);
      window.setTimeout(redirectToLogin, 900);
      return;
    }

    const employee = powerResult && powerResult.employee ? powerResult.employee : null;
    const employeePower = normalizePower(employee && employee.powerCode);

    if (!powerResult.success || !employee || !POWER_ALLOW_LIST.includes(employeePower)) {
      const message = powerResult.message || "此帳號沒有後台使用權限";
      showPermissionMessage(message, true);
      window.setTimeout(redirectToLogin, 900);
      return;
    }

    let moduleConfig;
    try {
      moduleConfig = await fetchModuleConfig();
      debugLog("moduleConfig", moduleConfig);
    } catch (error) {
      console.error("APTS module config fetch failed:", error);
      disableAllEntries("權限設定載入失敗");
      showPermissionMessage("權限設定載入失敗，已停用所有入口", true);
      return;
    }

    applyModulePermissions(moduleConfig, employeePower);
  }

  document.addEventListener("DOMContentLoaded", () => {
    initAptsState().catch((error) => {
      console.error("APTS state init failed:", error);
      disableAllEntries("後台權限檢查失敗");
      showPermissionMessage("後台權限檢查失敗，已停用所有入口", true);
    });
  });

  // TODO: 各 APTS 子模組若涉及資料查詢或修改，仍需在各自 PHP 再檢查員工權限，不能只依賴本入口頁前端控管
})();