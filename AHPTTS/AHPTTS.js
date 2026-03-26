/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTS.js
用途：國道客運訂票系統條款首頁控制
概略流程：
1) 指定條款 PDF 路徑並載入 iframe
2) 點擊「我同意此條款，繼續訂票」時，直接視為同意
3) 若未登入則先導向登入頁；若已登入則直接導向下一步訂票頁
========================================================================== */

document.addEventListener("DOMContentLoaded", () => {
  const frameEl = document.getElementById("AHPTTStermsFrame");
  const viewerEl = document.getElementById("AHPTTSterms");
  const agreeBtn = document.getElementById("AHPTTSAgreeBtn");

  const pdfPath = "AHPTTSterms.pdf";
  const nextHref = document.body.dataset.nextHref || "AHPTTSbooking.html";
  const loginHref = "../login/login.html";

  function getStateSafe() {
    try {
      if (window.AuroraBusState && typeof window.AuroraBusState.getState === "function") {
        return window.AuroraBusState.getState();
      }
    } catch (err) {
      console.error(err);
    }
    return null;
  }

  function isMemberLogin() {
    const st = getStateSafe();
    return !!(st && st.auth && st.auth.isLogin && st.auth.type === "member");
  }

  function persistTermsAgreeFlag() {
    try {
      sessionStorage.setItem("AHPTTS_TERMS_AGREED", "Y");
      sessionStorage.setItem("AHPTTS_LAST_AGREE_TIME", new Date().toISOString());
    } catch (err) {
      console.error(err);
    }
  }

  function persistLoginRedirect() {
    try {
      sessionStorage.setItem("loginRedirect", location.href);
    } catch (err) {
      console.error(err);
    }
  }

  function updateMemberAgreeStateIfPossible() {
    try {
      const st = getStateSafe();
      if (!st || !st.auth || !st.auth.isLogin || st.auth.type !== "member") return;

      if (st.profile) {
        st.profile.memberagree = "Yes";
      } else {
        st.profile = { memberagree: "Yes" };
      }

      if (typeof window.AuroraBusState.setState === "function") {
        window.AuroraBusState.setState(st);
        return;
      }

      localStorage.setItem("aurorabusState", JSON.stringify(st));
    } catch (err) {
      console.error(err);
    }
  }

  if (frameEl && viewerEl) {
    try {
      frameEl.src = pdfPath;
    } catch (err) {
      console.error(err);
      viewerEl.innerHTML = `
        <div class="AHPTTS-error">
          無法載入國道客運訂票條款 PDF，請確認檔案路徑是否正確
        </div>
      `;
    }
  }

  if (!agreeBtn) return;

  agreeBtn.addEventListener("click", () => {
    persistTermsAgreeFlag();
    updateMemberAgreeStateIfPossible();

    if (!isMemberLogin()) {
      alert("訂票系統需登入會員");
      persistLoginRedirect();
      location.href = loginHref;
      return;
    }

    location.href = nextHref;
  });
});