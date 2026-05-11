/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTSmenu.js
用途：AHPTTS 第 2～5 步流程導覽選單載入與目前步驟判斷
對應頁面：
- AHPTTBRD：流程選單第 1 格
- AHPTTBST：流程選單第 2 格
- AHPTTBO ：流程選單第 3 格
- AHPTTBC ：流程選單第 4 格
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const PAGE_STEP_MAP = {
    AHPTTSBRDpage: 1,
    AHPTTSBSTpage: 2,
    AHPTTSBOpage: 3,
    AHPTTSBCpage: 4
  };

  const AHPTTS_REAL_STEP_MAP = {
    AHPTTSBRDpage: 2,
    AHPTTSBSTpage: 3,
    AHPTTSBOpage: 4,
    AHPTTSBCpage: 5
  };

  const body = document.body;
  if (!body) return;

  const pageClass = Object.keys(PAGE_STEP_MAP).find((cls) => {
    return body.classList.contains(cls);
  });

  if (!pageClass) {
    return;
  }

  const menuStep = PAGE_STEP_MAP[pageClass];
  const realStep = AHPTTS_REAL_STEP_MAP[pageClass];

  try {
    if (realStep && window.AHPTTSstate?.setStep) {
      window.AHPTTSstate.setStep(realStep);
    }
  } catch (err) {
    console.warn("AHPTTSmenu setStep failed:", err);
  }

  const mountTarget = findMountTarget();
  if (!mountTarget) {
    console.warn("AHPTTSmenu mount target not found");
    return;
  }

  const menuWrap = document.createElement("section");
  menuWrap.id = "AHPTTSmenuRoot";
  menuWrap.className = "AHPTTSmenuRoot";
  menuWrap.setAttribute("aria-label", "AHPTTS 訂票流程進度");

  mountTarget.parentNode.insertBefore(menuWrap, mountTarget);

  try {
    const html = await fetchMenuHTML();
    menuWrap.innerHTML = html;

    if (window.AHPTTSmenuanimation?.apply) {
      window.AHPTTSmenuanimation.apply(menuWrap, menuStep);
    }
  } catch (err) {
    console.error("AHPTTSmenu load failed:", err);
    menuWrap.remove();
  }

  function findMountTarget() {
    return (
      document.querySelector(".AHPTTSBRD-card") ||
      document.querySelector(".AHPTTSBST-card") ||
      document.querySelector(".AHPTTSBO-card") ||
      document.querySelector(".AHPTTSBC-card")
    );
  }

  async function fetchMenuHTML() {
    const res = await fetch("../AHPTTSmenu/AHPTTSmenu.html", {
      method: "GET",
      cache: "no-store"
    });

    if (!res.ok) {
      throw new Error(`AHPTTSmenu.html 載入失敗：${res.status}`);
    }

    return await res.text();
  }
});