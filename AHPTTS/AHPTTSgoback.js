/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTSgoback.js
用途：AHPTTS 第 3～5 步專用返回上一流程
使用頁面：
- AHPTTBST：回 AHPTTBRD
- AHPTTBO ：回 AHPTTBST
- AHPTTBC ：回 AHPTTBO

原則：
- 第 2 步不使用
- 第 6～7 步不使用
- 若頁面有 data-parent-href，優先使用 data-parent-href
- 不清除 AHPTTSstate，因為返回是為了修改前一步資料
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", () => {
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

  const body = document.body;

  if (!body) return;

  const pageClass = Object.keys(PAGE_BACK_MAP).find((cls) => {
    return body.classList.contains(cls);
  });

  if (!pageClass) {
    return;
  }

  const fallbackHref = PAGE_BACK_MAP[pageClass];
  const targetHref = String(body.dataset.parentHref || fallbackHref || "").trim();

  if (!targetHref) {
    console.warn("AHPTTSgoback target href not found");
    return;
  }

  injectStyle();

  const existed = document.getElementById("AHPTTSGoBackBtn");
  if (existed) {
    existed.addEventListener("click", () => goBack(targetHref, pageClass));
    return;
  }

  const wrap = document.createElement("div");
  wrap.className = "AHPTTS-goback-wrap";

  const btn = document.createElement("button");
  btn.id = "AHPTTSGoBackBtn";
  btn.className = "AHPTTS-goback-btn";
  btn.type = "button";
  btn.textContent = "返回上一步修改";

  btn.addEventListener("click", () => goBack(targetHref, pageClass));

  wrap.appendChild(btn);

  const card =
    document.querySelector(".AHPTTSBST-card") ||
    document.querySelector(".AHPTTSBO-card") ||
    document.querySelector(".AHPTTSBC-card");

  const header =
    document.querySelector(".AHPTTSBST-header") ||
    document.querySelector(".AHPTTSBO-header") ||
    document.querySelector(".AHPTTSBC-header");

  if (card && card.parentNode) {
    card.parentNode.insertBefore(wrap, card);
  } else if (header && header.parentNode) {
    header.parentNode.insertBefore(wrap, header.nextSibling);
  } else {
    document.body.prepend(wrap);
  }

  try {
    const step = STEP_MAP[pageClass] || 0;
    if (step > 0) {
      window.AHPTTSstate?.setStep?.(step);
    }
  } catch (err) {
    console.warn("AHPTTSgoback setStep failed:", err);
  }

  async function goBack(href, cls) {
    try {
      const currentStep = STEP_MAP[cls] || 0;

      window.AHPTTSstate?.updateBooking?.({
        lastBackFromStep: currentStep,
        lastBackTime: new Date().toISOString()
      });
    } catch (err) {
      console.warn("AHPTTSgoback update state failed:", err);
    }

    try {
      if (typeof window.AHPTTSstate?.href === "function") {
        await window.AHPTTSstate.href(href);
        return;
      }

      if (typeof window.AuroraBusState?.href === "function") {
        await window.AuroraBusState.href(href);
        return;
      }
    } catch (err) {
      console.warn("AHPTTSgoback href fallback:", err);
    }

    window.location.href = href;
  }

  function injectStyle() {
    if (document.getElementById("AHPTTSgobackStyle")) return;

    const style = document.createElement("style");
    style.id = "AHPTTSgobackStyle";
    style.textContent = `
      .AHPTTS-goback-wrap {
        display: flex;
        justify-content: center;
        margin: 0 0 18px;
      }

      .AHPTTS-goback-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 220px;
        padding: 12px 24px;
        border: none;
        border-radius: 999px;
        color: white;
        font-size: 22px;
        font-weight: 400;
        cursor: pointer;
        background: linear-gradient(135deg, #6c5ce7, #a29bfe);
        box-shadow: 0 10px 20px rgba(0, 0, 0, .20);
        transition:
          transform .18s ease,
          box-shadow .18s ease,
          opacity .18s ease;
      }

      .AHPTTS-goback-btn:hover {
        transform: translateY(-2px);
        box-shadow: 0 14px 24px rgba(0, 0, 0, .24);
        opacity: .96;
      }

      .AHPTTS-goback-btn:active {
        transform: translateY(0);
      }

      @media (max-width: 760px) {
        .AHPTTS-goback-btn {
          width: 100%;
          min-width: 0;
          font-size: 20px;
        }
      }
    `;

    document.head.appendChild(style);
  }
});