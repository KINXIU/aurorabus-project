/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTS.js
用途：AHPTTS 第 1 步｜國道客運訂票條款首頁
流程：
1) 讀取 AuroraBusState 會員登入狀態
2) 使用者按下「我同意此條款，繼續訂票」
3) 若未登入會員，導向登入頁
4) 若已登入會員，記錄 AHPTTS 條款同意狀態
5) 導向第 2 步 AHPTTBRD
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const agreeBtn = document.getElementById("AHPTTSAgreeBtn");

  const nextHref =
    document.body.dataset.nextHref || "AHPTTBRD/AHPTTBRD.html";

  const fallbackLoginHref = "../login/login.html";

  function getAuroraState() {
    try {
      return window.AuroraBusState?.getState?.() || null;
    } catch (err) {
      console.error("AHPTTS get AuroraBusState failed:", err);
      return null;
    }
  }

  function getMemberFromAuroraState() {
    const st = getAuroraState();

    if (
      !st ||
      !st.auth ||
      st.auth.isLogin !== true ||
      st.auth.type !== "member" ||
      !st.auth.ID
    ) {
      return null;
    }

    return {
      memberID: String(st.auth.ID || "").trim(),
      memberName: String(st.auth.name || "").trim()
    };
  }

  async function goHref(target) {
    const href = String(target || "").trim();
    if (!href) return;

    try {
      if (typeof window.AuroraBusState?.href === "function") {
        await window.AuroraBusState.href(href);
        return;
      }
    } catch (err) {
      console.error("AHPTTS href failed:", err);
    }

    location.href = href;
  }

  function saveAgreement(member) {
    try {
      sessionStorage.setItem("AHPTTS_TERMS_AGREE", "true");
      sessionStorage.setItem("AHPTTS_TERMS_AGREE_TIME", new Date().toISOString());

      if (member?.memberID) {
        sessionStorage.setItem("AHPTTS_MEMBER_ID", member.memberID);
      }

      if (member?.memberName) {
        sessionStorage.setItem("AHPTTS_MEMBER_NAME", member.memberName);
      }
    } catch (err) {
      console.warn("AHPTTS save agreement failed:", err);
    }

    try {
      window.AHPTTSstate?.setStep?.(1);
      window.AHPTTSstate?.updateBooking?.({
        memberID: member?.memberID || "",
        termsAgree: true
      });
    } catch (err) {
      console.warn("AHPTTSstate 尚未完成或不可用：", err);
    }
  }

  async function handleAgreeClick() {
    if (!agreeBtn) return;

    agreeBtn.disabled = true;

    const member = getMemberFromAuroraState();

    if (!member) {
      alert("請先登入會員後再使用國道客運訂票系統");
      agreeBtn.disabled = false;

      const loginHref =
        typeof window.AuroraBusState?.getLoginUrl === "function"
          ? window.AuroraBusState.getLoginUrl()
          : fallbackLoginHref;

      await goHref(loginHref);
      return;
    }

    saveAgreement(member);

    await goHref(nextHref);
  }

  if (!agreeBtn) {
    console.error("AHPTTSAgreeBtn not found");
    return;
  }

  agreeBtn.addEventListener("click", handleAgreeClick);
});