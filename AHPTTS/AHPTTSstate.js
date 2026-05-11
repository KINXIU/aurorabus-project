/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTSstate.js
用途：AHPTTS 國道客運訂票系統流程狀態管理
使用範圍：AHPTTS 第 1～7 步全站共用

責任：
1. 記錄目前流程步驟
2. 暫存前端流程顯示用資料
3. 提供 setStep / getStep / updateBooking / getBooking / clearBooking
4. 提供 href / replace 導頁包裝，優先使用 AuroraBusState.href / replace
5. 第 2～6 步若流程尚未完成，關閉 / 重新整理頁面時提示使用者
6. 下一步、上一步等系統內部導頁不觸發離開網站提示
========================================================================== */

"use strict";

(function () {
  const STORAGE_KEY = "AURORABUS_AHPTTS_STATE";
  const INTERNAL_NAV_KEY = "AURORABUS_AHPTTS_INTERNAL_NAV";

  let internalNavigation = false;
  let internalNavigationTimer = null;

  const DEFAULT_STATE = {
    step: 1,
    updatedtime: "",

    booking: {
      memberID: "",
      memberName: "",

      routeID: "",
      routeName: "",
      routedirection: "",
      directionDisplay: "",
      directionMode: "",

      traveldate: "",
      depday: "",

      routestain: "",
      routestafinish: "",
      startNo: "",
      finishNo: "",
      schedule: "",

      fullticketvalue: 0,
      halfticketvalue: 0,
      tickettotalvalue: 0,
      fullticketfare: 0,
      halfticketfare: 0,
      orderprice: 0,

      orderID: "",
      paymentID: "",
      paystate: "",
      orderstate: "",
      finalResult: "",

      lastBackFromStep: "",
      lastBackTime: ""
    }
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function nowText() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");

    return [
      d.getFullYear(),
      pad(d.getMonth() + 1),
      pad(d.getDate())
    ].join("-") + " " + [
      pad(d.getHours()),
      pad(d.getMinutes()),
      pad(d.getSeconds())
    ].join(":");
  }

  function normalizeText(value) {
    return String(value ?? "").trim();
  }

  function normalizeNumber(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function safeParse(raw) {
    try {
      const obj = JSON.parse(raw);
      return obj && typeof obj === "object" ? obj : null;
    } catch {
      return null;
    }
  }

  function mergeState(base, incoming) {
    const next = clone(base);

    if (!incoming || typeof incoming !== "object") {
      return next;
    }

    if (Number.isFinite(Number(incoming.step))) {
      next.step = Number(incoming.step);
    }

    if (incoming.updatedtime) {
      next.updatedtime = String(incoming.updatedtime);
    }

    if (incoming.booking && typeof incoming.booking === "object") {
      next.booking = {
        ...next.booking,
        ...incoming.booking
      };
    }

    return next;
  }

  function loadState() {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed = raw ? safeParse(raw) : null;

    return mergeState(DEFAULT_STATE, parsed);
  }

  function saveState(state) {
    const next = mergeState(DEFAULT_STATE, state);
    next.updatedtime = nowText();

    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return clone(next);
  }

  function getState() {
    return clone(loadState());
  }

  function setStep(step) {
    const n = Number(step);

    if (!Number.isInteger(n) || n < 1 || n > 7) {
      console.warn("AHPTTSstate.setStep step must be 1~7:", step);
      return getState();
    }

    const state = loadState();
    state.step = n;

    return saveState(state);
  }

  function getStep() {
    return loadState().step;
  }

  function updateBooking(partial) {
    if (!partial || typeof partial !== "object") {
      return getBooking();
    }

    const state = loadState();

    state.booking = {
      ...state.booking,
      ...partial
    };

    saveState(state);
    return getBooking();
  }

  function getBooking() {
    return clone(loadState().booking);
  }

  function clearBooking() {
    const cleared = clone(DEFAULT_STATE);
    cleared.updatedtime = nowText();

    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(cleared));
    return clone(cleared);
  }

  function removeKeys(keys) {
    const list = Array.isArray(keys) ? keys : [];
    const state = loadState();

    list.forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(state.booking, key)) {
        state.booking[key] = DEFAULT_STATE.booking[key] ?? "";
      }
    });

    saveState(state);
    return getBooking();
  }

  function setInternalNavigation(value = true, duration = 8000) {
    internalNavigation = value === true;

    if (internalNavigation) {
      try {
        sessionStorage.setItem(INTERNAL_NAV_KEY, String(Date.now()));
      } catch {}

      if (internalNavigationTimer) {
        clearTimeout(internalNavigationTimer);
      }

      internalNavigationTimer = setTimeout(() => {
        internalNavigation = false;

        try {
          sessionStorage.removeItem(INTERNAL_NAV_KEY);
        } catch {}
      }, duration);
    } else {
      try {
        sessionStorage.removeItem(INTERNAL_NAV_KEY);
      } catch {}
    }
  }

  function isInternalNavigation() {
    if (internalNavigation === true) {
      return true;
    }

    try {
      const raw = sessionStorage.getItem(INTERNAL_NAV_KEY);
      const t = Number(raw || 0);

      if (t > 0 && Date.now() - t <= 8000) {
        return true;
      }
    } catch {}

    return false;
  }

  function hasDraftBooking(booking) {
    const b = booking || {};

    return (
      normalizeText(b.routeID) !== "" ||
      normalizeText(b.routedirection) !== "" ||
      normalizeText(b.traveldate) !== "" ||
      normalizeText(b.routestain) !== "" ||
      normalizeText(b.routestafinish) !== "" ||
      normalizeText(b.startNo) !== "" ||
      normalizeText(b.finishNo) !== "" ||
      normalizeText(b.schedule) !== "" ||
      normalizeNumber(b.fullticketvalue) > 0 ||
      normalizeNumber(b.halfticketvalue) > 0 ||
      normalizeNumber(b.tickettotalvalue) > 0 ||
      normalizeNumber(b.orderprice) > 0 ||
      normalizeText(b.orderID) !== "" ||
      normalizeText(b.paymentID) !== ""
    );
  }

  function isBookingFinished(booking) {
    const b = booking || {};

    const finalResult = normalizeText(b.finalResult).toLowerCase();
    const paystate = normalizeText(b.paystate).toLowerCase();
    const orderstate = normalizeText(b.orderstate).toLowerCase();

    return (
      finalResult === "success" ||
      finalResult === "failed" ||
      paystate === "success" ||
      orderstate === "paid"
    );
  }

  function shouldWarnUnfinishedBooking() {
    if (isInternalNavigation()) {
      return false;
    }

    const state = loadState();
    const step = Number(state.step || 1);
    const booking = state.booking || {};

    if (step < 2 || step > 6) {
      return false;
    }

    if (!hasDraftBooking(booking)) {
      return false;
    }

    if (isBookingFinished(booking)) {
      return false;
    }

    return true;
  }

  async function href(target) {
    const url = String(target || "").trim();

    if (!url) return;

    setInternalNavigation(true, 8000);

    try {
      if (
        window.AuroraBusState &&
        typeof window.AuroraBusState.href === "function"
      ) {
        await window.AuroraBusState.href(url);
        return;
      }
    } catch (err) {
      console.warn("AHPTTSstate href fallback:", err);
    }

    window.location.href = url;
  }

  async function replace(target) {
    const url = String(target || "").trim();

    if (!url) return;

    setInternalNavigation(true, 8000);

    try {
      if (
        window.AuroraBusState &&
        typeof window.AuroraBusState.replace === "function"
      ) {
        await window.AuroraBusState.replace(url);
        return;
      }
    } catch (err) {
      console.warn("AHPTTSstate replace fallback:", err);
    }

    window.location.replace(url);
  }

  function syncFromAuroraBusState() {
    try {
      const st = window.AuroraBusState?.getState?.();

      if (!st?.auth?.isLogin || st.auth.type !== "member") {
        return getBooking();
      }

      return updateBooking({
        memberID: String(st.auth.ID || "").trim(),
        memberName: String(st.auth.name || "").trim()
      });
    } catch (err) {
      console.warn("AHPTTSstate syncFromAuroraBusState failed:", err);
      return getBooking();
    }
  }

  function bindBeforeUnloadGuard() {
    window.addEventListener("beforeunload", (e) => {
      try {
        if (!shouldWarnUnfinishedBooking()) {
          return;
        }

        e.preventDefault();
        e.returnValue = "";
        return "";
      } catch {
        // ignore
      }
    });
  }

  function isAHPTTSInternalTarget(target) {
    const el = target?.closest?.(
      "button, a, [data-next-href], [data-parent-href], [data-ahptts-internal-nav]"
    );

    if (!el) return false;

    const id = String(el.id || "");
    const text = String(el.textContent || "").trim();
    const hrefValue = String(el.getAttribute?.("href") || "");

    if (el.hasAttribute("data-ahptts-internal-nav")) return true;
    if (id.startsWith("AHPTTS") && (id.includes("Next") || id.includes("Submit"))) return true;
    if (text.includes("下一步")) return true;
    if (text.includes("前往付款")) return true;
    if (hrefValue.includes("/AHPTTS/")) return true;
    if (hrefValue.includes("AHPTT")) return true;

    return false;
  }

  function bindInternalNavigationGuard() {
    document.addEventListener("click", (e) => {
      try {
        if (isAHPTTSInternalTarget(e.target)) {
          setInternalNavigation(true, 8000);
        }
      } catch {
        // ignore
      }
    }, true);

    document.addEventListener("submit", () => {
      setInternalNavigation(true, 8000);
    }, true);
  }

  window.AHPTTSstate = {
    getState,
    setStep,
    getStep,
    updateBooking,
    getBooking,
    clearBooking,
    removeKeys,

    setInternalNavigation,
    isInternalNavigation,
    shouldWarnUnfinishedBooking,

    href,
    replace,
    syncFromAuroraBusState
  };

  try {
    syncFromAuroraBusState();
    bindInternalNavigationGuard();
    bindBeforeUnloadGuard();
  } catch {
    // ignore
  }
})();