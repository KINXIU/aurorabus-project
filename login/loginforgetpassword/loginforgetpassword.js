/* ==========================================================================
[A 模組資訊]
檔案名稱：loginforgetpassword.js
作用頁面：loginforgetpassword.html
模組定位：忘記密碼流程控制（memberID + membergmail 驗證、冷卻時間、導回登入頁）
輸入來源：
- DOM：#forgetForm #memberIdInput #gmailInput #btnSendMail
- 後端：loginforgetpassword.php（POST JSON）
========================================================================== */

(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const form = $("forgetForm");
  const memberIdInput = $("memberIdInput");
  const gmailInput = $("gmailInput");
  const btnSendMail = $("btnSendMail");

  const ENDPOINT = "loginforgetpassword.php";
  const parentHref = document.body?.dataset?.parentHref || "../login.html";

  const COOLDOWN_MS = 60 * 1000;
  const COOLDOWN_KEY = "AURORA_FORGETPWD_LASTSEND";

  const normalize = (v) => String(v ?? "").trim();
  const normalizeGmail = (v) => normalize(v).toLowerCase();

  const setBusy = (busy) => {
    if (!btnSendMail) return;

    btnSendMail.disabled = !!busy;
    btnSendMail.style.opacity = busy ? "0.65" : "1";
    btnSendMail.style.cursor = busy ? "not-allowed" : "pointer";
  };

  const getCooldownLeftMs = () => {
    const last = Number(sessionStorage.getItem(COOLDOWN_KEY) || "0");
    const diff = Date.now() - last;
    return diff >= COOLDOWN_MS ? 0 : COOLDOWN_MS - diff;
  };

  const setCooldownNow = () => {
    sessionStorage.setItem(COOLDOWN_KEY, String(Date.now()));
  };

  const goLogin = () => {
    window.location.href = parentHref;
  };

  const callApi = async ({ memberID, membergmail }) => {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8"
      },
      body: JSON.stringify({
        memberID,
        membergmail
      }),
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

  const handleSend = async () => {
    const memberID = normalize(memberIdInput?.value);
    const membergmail = normalizeGmail(gmailInput?.value);

    if (!memberID) {
      alert("請先輸入會員帳號");
      memberIdInput?.focus();
      return;
    }

    if (!membergmail) {
      alert(`會員帳號 ${memberID} 請輸入 Gmail 以進行驗證`);
      gmailInput?.focus();
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(membergmail)) {
      alert("目前輸入的 Gmail 格式不正確");
      gmailInput?.focus();
      return;
    }

    const left = getCooldownLeftMs();

    if (left > 0) {
      alert(`發送驗證信件需間隔一分鐘以上方可再次發送（剩餘約 ${Math.ceil(left / 1000)} 秒）`);
      return;
    }

    setBusy(true);

    try {
      const r = await callApi({
        memberID,
        membergmail
      });

      const code = String(r.code || "").trim().toUpperCase();

      if (code === "MISSING_MEMBERID") {
        alert("請先輸入會員帳號");
        memberIdInput?.focus();
        return;
      }

      if (code === "MISSING_MEMBERGMAIL") {
        alert(`會員帳號 ${memberID} 請輸入 Gmail 以進行驗證`);
        gmailInput?.focus();
        return;
      }

      if (code === "NO_ACCOUNT") {
        const go = confirm(`目前所輸入之會員帳號 ${memberID} 尚未註冊。\n\n按「確定」前往註冊頁面`);

        if (go) {
          window.location.href = "../loginregister/loginregister.html";
        }

        return;
      }

      if (code === "NO_GMAIL") {
        alert(`會員帳號 ${memberID} 尚未設定 Gmail，需要設定 Gmail 方可使用重設密碼功能`);
        return;
      }

      if (code === "MEMBERGMAIL_NOT_MATCH") {
        alert(`會員帳號 ${memberID} 與所輸入之 Gmail 不符`);
        return;
      }

      if (code === "DISABLED") {
        alert(`帳號 ${memberID} 目前為停用狀態，無法使用忘記密碼功能，請先登入後啟用帳號，或聯繫阿偌亞客運客服中心 (03)495-9758`);
        return;
      }

      if (code === "BANNED") {
        alert(`帳號 ${memberID} 已遭停權，請聯繫阿偌亞客運客服中心 (03)495-9758`);
        return;
      }

      if (code === "MAIL_SENT") {
        setCooldownNow();

        alert(
          `密碼重設驗證信已寄至會員帳號 ${memberID} 的 Gmail ${r.membergmail || membergmail} 信箱中，請至郵件信箱中查看並更改密碼`
        );

        goLogin();
        return;
      }

      if (code === "WEBHOOK_FAIL") {
        alert("驗證資料已建立，但寄信服務暫時異常，請聯繫阿偌亞客運客服中心 (03)495-9758");
        return;
      }

      alert(`系統忙碌中，請聯繫阿偌亞客運客服中心 (03)495-9758（code: ${code || "UNKNOWN"}）`);
    } catch (err) {
      console.error(err);
      alert("系統連線失敗或回傳格式異常，請聯繫阿偌亞客運客服中心 (03)495-9758");
    } finally {
      setBusy(false);
    }
  };

  const init = () => {
    if (!btnSendMail) {
      console.error("找不到 #btnSendMail，請確認 loginforgetpassword.html 的按鈕 ID");
      return;
    }

    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      handleSend();
    });

    btnSendMail.addEventListener("click", handleSend);

    gmailInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleSend();
      }
    });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();