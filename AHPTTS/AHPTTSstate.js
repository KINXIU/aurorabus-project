/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTSstate.js
用途：AHPTTS 國道客運訂票系統流程狀態管理
使用範圍：AHPTTS 第 1～7 步全站共用

責任：
1. 記錄目前流程步驟
2. 暫存前端流程顯示用資料
3. 提供 setStep / getStep / updateBooking / getBooking / clearBooking
4. 提供 href 導頁包裝，優先使用 AuroraBusState.href
========================================================================== */

"use strict";

(function () {
  const STORAGE_KEY = "AURORABUS_AHPTTS_STATE";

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
      finalResult: ""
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

  async function href(target) {
    const url = String(target || "").trim();

    if (!url) return;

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

  window.AHPTTSstate = {
    getState,
    setStep,
    getStep,
    updateBooking,
    getBooking,
    clearBooking,
    removeKeys,
    href,
    syncFromAuroraBusState
  };

  try {
    syncFromAuroraBusState();
  } catch {
    // ignore
  }
})();