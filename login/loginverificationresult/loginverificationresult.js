/* ==========================================================================
[A 模組資訊]
檔案名稱：loginverificationresult.js
作用頁面：loginverificationresult.html
模組定位：忘記密碼 token 驗證結果流程控制
========================================================================== */

(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const img = $("loginverificationresultImage");
  const title = $("loginverificationresultTitle");
  const message = $("loginverificationresultMessage");

  const successBox = $("loginverificationresultSuccessBox");
  const failBox = $("loginverificationresultFailBox");
  const failReason = $("loginverificationresultFailReason");

  const newPasswordInput = $("loginverificationresultNewPassword");
  const confirmPasswordInput = $("loginverificationresultConfirmPassword");
  const btnToggleNewPassword = $("loginverificationresultBtnToggleNewPassword");
  const btnToggleConfirmPassword = $("loginverificationresultBtnToggleConfirmPassword");
  const btnChangePassword = $("loginverificationresultBtnChangePassword");
  const btnBackLogin = $("loginverificationresultBtnBackLogin");

  const OK_IMAGE = "../../輔助檔案/html圖片素材/OK.png";
  const ERROR_IMAGE = "../../輔助檔案/html圖片素材/ERROR.png";
  const ENDPOINT = "loginverificationresult.php";

  const parentHref = document.body?.dataset?.parentHref || "../login.html";

  let currentToken = "";
  let verificationSuccess = false;
  let passwordChanged = false;
  let expireTimer = null;
  let tokenExpired = false;

  const normalize = (v) => String(v ?? "").trim();

  const getTokenFromUrl = () => {
    const params = new URLSearchParams(window.location.search);
    return normalize(params.get("token"));
  };

  const isValidPassword = (pwd) => /^[\x21-\x7E]{8,20}$/.test(String(pwd || ""));

  const goLogin = () => {
    window.location.href = parentHref;
  };

  const shouldWarnBeforeLeaving = () => {
    return verificationSuccess === true && passwordChanged === false && tokenExpired === false;
  };

  const confirmLeaveWithoutReset = () => {
    if (!shouldWarnBeforeLeaving()) return true;

    return confirm(
      "當前密碼尚未完成重設變更，按確定將不保存當前資料並返回登入頁，按取消繼續變更密碼"
    );
  };

  const setBusy = (busy) => {
    if (!btnChangePassword) return;

    btnChangePassword.disabled = !!busy;
    btnChangePassword.style.opacity = busy ? "0.65" : "1";
    btnChangePassword.style.cursor = busy ? "not-allowed" : "pointer";
  };

  const api = async (payload) => {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8"
      },
      body: JSON.stringify(payload),
      cache: "no-store"
    });

    const data = await res.json().catch(() => null);

    if (!data) {
      throw new Error("SERVER_NOT_JSON");
    }

    return data?.data && typeof data.data === "object"
      ? { ...data, ...data.data }
      : data;
  };

  const failReasonByCode = (code) => {
    switch (String(code || "").toUpperCase()) {
      case "MISSING_TOKEN":
        return "驗證連結缺少 token，請重新申請密碼重設信";
      case "TOKEN_NOT_FOUND":
        return "查無此驗證資料，請確認連結是否正確或重新申請密碼重設信";
      case "TOKEN_NOT_PENDING":
        return "此驗證連結已使用、已取消或已失效，請重新申請密碼重設信";
      case "TOKEN_EXPIRED":
        return "此驗證連結已超過有效時間，請重新申請密碼重設信";
      case "MEMBER_NOT_FOUND":
        return "查無對應會員資料，請聯繫阿偌亞客運客服中心 (03)495-9758";
      case "SERVER_ERROR":
        return "系統驗證時發生錯誤，請聯繫阿偌亞客運客服中心 (03)495-9758";
      default:
        return "驗證失敗，請重新申請密碼重設信";
    }
  };

  const setSuccessView = (data) => {
    verificationSuccess = true;
    tokenExpired = false;

    if (img) img.src = OK_IMAGE;

    if (title) {
      title.textContent = "密碼重設驗證成功";
    }

    if (message) {
      const membername = normalize(data.membername || data.memberID || "會員");
      message.textContent = `親愛的 ${membername}，請輸入新密碼完成密碼重設`;
    }

    successBox?.classList.remove("is-hidden");
    failBox?.classList.add("is-hidden");

    const remainingSeconds = Number(data.remainingSeconds || 0);
    if (remainingSeconds > 0) {
      startExpireTimer(remainingSeconds);
    }
  };

  const setFailView = (reason) => {
    verificationSuccess = false;

    if (img) img.src = ERROR_IMAGE;

    if (title) {
      title.textContent = "密碼重設驗證失敗";
    }

    if (message) {
      message.textContent = "此密碼重設連結無法使用";
    }

    if (failReason) {
      failReason.textContent = reason || "驗證失敗，請重新申請密碼重設信";
    }

    successBox?.classList.add("is-hidden");
    failBox?.classList.remove("is-hidden");
  };

  const startExpireTimer = (remainingSeconds) => {
    if (expireTimer) {
      clearTimeout(expireTimer);
      expireTimer = null;
    }

    const ms = Math.max(1, remainingSeconds) * 1000;

    expireTimer = setTimeout(() => {
      if (passwordChanged) return;

      tokenExpired = true;
      verificationSuccess = false;
      alert("密碼重設驗證已超過五分鐘，變更失敗，即將返回登入頁面");
      goLogin();
    }, ms);
  };

  const togglePasswordVisible = (input, button) => {
    if (!input || !button) return;

    const willShow = input.type === "password";
    input.type = willShow ? "text" : "password";
    button.setAttribute("aria-pressed", willShow ? "true" : "false");
  };

  const verifyToken = async () => {
    currentToken = getTokenFromUrl();

    if (!currentToken) {
      setFailView(failReasonByCode("MISSING_TOKEN"));
      return;
    }

    try {
      const r = await api({
        action: "verify",
        token: currentToken
      });

      if (r.success) {
        setSuccessView(r);
        return;
      }

      setFailView(r.message || failReasonByCode(r.code));
    } catch (err) {
      setFailView("系統連線失敗或回傳格式異常，請聯繫阿偌亞客運客服中心 (03)495-9758");
    }
  };

  const submitNewPassword = async () => {
    if (tokenExpired) {
      alert("密碼重設驗證已超過五分鐘，變更失敗，即將返回登入頁面");
      goLogin();
      return;
    }

    const newPassword = String(newPasswordInput?.value || "");
    const confirmPassword = String(confirmPasswordInput?.value || "");

    if (!isValidPassword(newPassword)) {
      alert("新密碼須輸入 8～20 個半形字元，可包含英文、數字或特殊符號，且不可輸入全形");
      newPasswordInput?.focus();
      return;
    }

    if (!isValidPassword(confirmPassword)) {
      alert("確認密碼須輸入 8～20 個半形字元，可包含英文、數字或特殊符號，且不可輸入全形");
      confirmPasswordInput?.focus();
      return;
    }

    if (newPassword !== confirmPassword) {
      alert("兩次輸入的新密碼不一致，請重新確認");
      confirmPasswordInput?.focus();
      return;
    }

    setBusy(true);

    try {
      const r = await api({
        action: "reset_password",
        token: currentToken,
        newPassword,
        confirmPassword
      });

      if (!r.success) {
        tokenExpired = String(r.code || "").toUpperCase() === "TOKEN_EXPIRED";
        alert((r.message || failReasonByCode(r.code)) + "\n即將返回登入頁面");
        goLogin();
        return;
      }

      passwordChanged = true;
      verificationSuccess = false;

      if (expireTimer) {
        clearTimeout(expireTimer);
        expireTimer = null;
      }

      alert("密碼已經變更完成，即將返回登入頁面");
      goLogin();
    } catch (err) {
      alert("系統連線失敗或回傳格式異常，變更失敗，即將返回登入頁面");
      goLogin();
    } finally {
      setBusy(false);
    }
  };

  const bindLeaveGuard = () => {
    document.addEventListener("click", (e) => {
      const target = e.target?.closest?.("a, button");
      if (!target) return;

      const isBackButton =
        target.id === "gobackBtn" ||
        target.id === "btnGoBack" ||
        target.classList.contains("gobackBtn") ||
        target.classList.contains("goBackBtn") ||
        target.getAttribute("data-action") === "goback";

      if (!isBackButton) return;
      if (!shouldWarnBeforeLeaving()) return;

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      if (confirmLeaveWithoutReset()) {
        goLogin();
      }
    }, true);

    window.addEventListener("beforeunload", (e) => {
      if (!shouldWarnBeforeLeaving()) return;
      e.preventDefault();
      e.returnValue = "";
    });
  };

  const init = () => {
    bindLeaveGuard();

    btnBackLogin?.addEventListener("click", goLogin);
    btnChangePassword?.addEventListener("click", submitNewPassword);

    btnToggleNewPassword?.addEventListener("click", () => {
      togglePasswordVisible(newPasswordInput, btnToggleNewPassword);
    });

    btnToggleConfirmPassword?.addEventListener("click", () => {
      togglePasswordVisible(confirmPasswordInput, btnToggleConfirmPassword);
    });

    confirmPasswordInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submitNewPassword();
      }
    });

    verifyToken();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();