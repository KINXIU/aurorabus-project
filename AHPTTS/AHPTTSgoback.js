/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTSgoback.js
用途：AHPTTS 第 3～5 步專用左上角返回上一流程
使用頁面：
- AHPTTBST：回 AHPTTBRD
- AHPTTBO ：回 AHPTTBST
- AHPTTBC ：回 AHPTTBO

原則：
- 第 2 步不使用
- 第 6～7 步不使用
- 不再額外產生「返回上一步修改」按鈕
- 直接綁定全站左上角 goback 按鈕
- 返回前提示：返回上一步將不會保存當前步驟資料
- 使用者按確定才返回，取消則留在原頁
- 返回上一步屬於系統內部導頁，不觸發離開網站提示
========================================================================== */

"use strict";

(function () {
  const PAGE_BACK_MAP = {
    AHPTTSBSTpage: "../AHPTTBRD/AHPTTBRD.html",
    AHPTTSBOpage: "../AHPTTBST/AHPTTBST.html",
    AHPTTSBCpage: "../AHPTTBO/AHPTTBO.html"
  };

  const STEP_MAP = {
    AHPTTSBSTpage: 3,
    AHPTTSBOpage: 4,
    AHPTTSBCpage: 5
  };

  const TARGET_STEP_MAP = {
    AHPTTSBSTpage: 2,
    AHPTTSBOpage: 3,
    AHPTTSBCpage: 4
  };

  const CLEAR_KEYS_MAP = {
    AHPTTSBSTpage: [
      "routestain",
      "routestafinish",
      "startNo",
      "finishNo",
      "schedule",

      "fullticketvalue",
      "halfticketvalue",
      "tickettotalvalue",
      "fullticketfare",
      "halfticketfare",
      "orderprice",

      "orderID",
      "paymentID",
      "paystate",
      "orderstate",
      "finalResult"
    ],

    AHPTTSBOpage: [
      "fullticketvalue",
      "halfticketvalue",
      "tickettotalvalue",
      "fullticketfare",
      "halfticketfare",
      "orderprice",

      "orderID",
      "paymentID",
      "paystate",
      "orderstate",
      "finalResult"
    ],

    AHPTTSBCpage: [
      "orderID",
      "paymentID",
      "paystate",
      "orderstate",
      "finalResult"
    ]
  };

  document.addEventListener("DOMContentLoaded", bindAHPTTSGoBack);
  window.addEventListener("AURORA_MENU_LOADED", bindAHPTTSGoBack);

  function getPageClass() {
    const body = document.body;

    if (!body) return "";

    return Object.keys(PAGE_BACK_MAP).find((cls) => {
      return body.classList.contains(cls);
    }) || "";
  }

  function getTargetHref(pageClass) {
    const fallbackHref = PAGE_BACK_MAP[pageClass] || "";
    return String(document.body?.dataset?.parentHref || fallbackHref || "").trim();
  }

  async function playMenuReverse(pageClass) {
    const menuRoot = document.getElementById("AHPTTSmenuRoot") || document;

    const MENU_STEP_MAP = {
      AHPTTSBSTpage: 2,
      AHPTTSBOpage: 3,
      AHPTTSBCpage: 4
    };

    const TARGET_MENU_STEP_MAP = {
      AHPTTSBSTpage: 1,
      AHPTTSBOpage: 2,
      AHPTTSBCpage: 3
    };

    const currentMenuStep = MENU_STEP_MAP[pageClass] || 1;
    const targetMenuStep = TARGET_MENU_STEP_MAP[pageClass] || 1;

    try {
      if (window.AHPTTSmenuanimation?.reverseTo) {
        await window.AHPTTSmenuanimation.reverseTo(
          menuRoot,
          currentMenuStep,
          targetMenuStep
        );
      }
    } catch (err) {
      console.warn("AHPTTSgoback reverse animation failed:", err);
    }
  }

  function bindAHPTTSGoBack() {
    const pageClass = getPageClass();

    if (!pageClass) {
      return;
    }

    const gobackBtn = document.querySelector(
      "#goback, #gobackBtn, .goback-btn, [data-action='goback']"
    );

    if (!gobackBtn || gobackBtn.__AHPTTS_GOBACK_BOUND__) {
      return;
    }

    gobackBtn.__AHPTTS_GOBACK_BOUND__ = true;

    gobackBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      const tag = String(gobackBtn.tagName || "").toLowerCase();

      if (tag === "a") {
        gobackBtn.removeAttribute("href");
      }

      gobackBtn.removeAttribute("onclick");

      const ok = window.confirm("返回上一步將不會保存當前步驟資料，確定返回嗎？");

      if (!ok) {
        return false;
      }

      await goBack(pageClass);
      return false;
    }, true);
  }

  async function goBack(pageClass) {
    const href = getTargetHref(pageClass);

    if (!href) {
      console.warn("AHPTTSgoback target href not found");
      return;
    }

    const currentStep = STEP_MAP[pageClass] || 0;
    const targetStep = TARGET_STEP_MAP[pageClass] || 0;
    const clearKeys = CLEAR_KEYS_MAP[pageClass] || [];

    try {
      window.AHPTTSstate?.setInternalNavigation?.(true, 8000);

      await playMenuReverse(pageClass);

      if (clearKeys.length) {
        window.AHPTTSstate?.removeKeys?.(clearKeys);
      }

      window.AHPTTSstate?.updateBooking?.({
        lastBackFromStep: currentStep,
        lastBackTime: new Date().toISOString()
      });

      if (targetStep > 0) {
        window.AHPTTSstate?.setStep?.(targetStep);
      }
    } catch (err) {
      console.warn("AHPTTSgoback update state failed:", err);
    }

    try {
      if (typeof window.AHPTTSstate?.href === "function") {
        await window.AHPTTSstate.href(href);
        return;
      }

      if (typeof window.AuroraBusState?.href === "function") {
        window.AHPTTSstate?.setInternalNavigation?.(true, 8000);
        await window.AuroraBusState.href(href);
        return;
      }
    } catch (err) {
      console.warn("AHPTTSgoback href fallback:", err);
    }

    window.location.href = href;
  }
})();