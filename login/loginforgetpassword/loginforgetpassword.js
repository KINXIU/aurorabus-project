/* ==========================================================================
[A 模組資訊]
檔案名稱：loginforgetpassword.js
作用頁面：loginforgetpassword.html
模組定位：忘記密碼流程控制（狀態查詢、停用啟用確認、冷卻時間、導回登入頁）
輸入來源：
- DOM：#memberIdInput #emailInput #btnSendMail
- 後端：loginforgetpassword.php（POST JSON）
輸出結果：
- alert / confirm 提示
- sessionStorage 冷卻時間記錄
- location.href 回登入頁
========================================================================== */

/* [概略流程]
1. 取得 DOM 與父層 href（data-parent-href）
2. 冷卻機制：1 分鐘內禁止重送
3. 點擊送出 → 先做基本檢查（帳號/郵件）
4. 呼叫 PHP 取得會員狀態（NO_ACCOUNT / NO_EMAIL / NEED_ACTIVATE / BANNED / MAIL_SENT）
5. NEED_ACTIVATE 走 confirm 啟用 → 再呼叫 PHP activate=true
6. 成功後提示並回登入頁
*/

(() => { // IIFE 包裝
  "use strict"; // 嚴格模式

  const $ = (sel, root = document) => root.querySelector(sel); // querySelector 快捷

  const form = $("#forgetForm"); // 表單容器
  const memberIdInput = $("#memberIdInput"); // 帳號欄位
  const emailInput = $("#emailInput"); // 郵件欄位
  const btnSendMail = $("#btnSendMail"); // 送出按鈕

  const parentHref = document.body?.dataset?.parentHref || "../login.html"; // 父層登入頁
  const ENDPOINT = "loginforgetpassword.php"; // PHP 端點

  const COOLDOWN_MS = 60 * 1000; // 冷卻時間（毫秒）
  const COOLDOWN_KEY = "AURORA_FORGETPWD_LASTSEND"; // 冷卻記錄 key

  const normalize = (v) => String(v ?? "").trim(); // 字串 trim
  const normalizeEmail = (v) => normalize(v).toLowerCase(); // email 正規化
  const now = () => Date.now(); // 取當下時間

  const setBusy = (busy) => { // 按鈕忙碌狀態
    if (!btnSendMail) return; // 防呆
    btnSendMail.disabled = !!busy; // disable
    btnSendMail.style.opacity = busy ? "0.7" : "1"; // 視覺提示
    btnSendMail.style.cursor = busy ? "not-allowed" : "pointer"; // 游標提示
  };

  const getCooldownLeftMs = () => { // 剩餘冷卻時間
    const last = Number(sessionStorage.getItem(COOLDOWN_KEY) || "0"); // 讀取上次時間
    const diff = now() - last; // 計算差值
    return diff >= COOLDOWN_MS ? 0 : COOLDOWN_MS - diff; // 回傳剩餘
  };

  const setCooldownNow = () => { sessionStorage.setItem(COOLDOWN_KEY, String(now())); }; // 設定冷卻時間
  const goParentLogin = () => { window.location.href = parentHref; }; // 回登入頁

  const callApi = async ({ memberid, activate = false }) => { // 呼叫 PHP
    const payload = { memberid }; // 最小 payload
    if (activate) payload.activate = true; // 需要啟用時帶旗標

    const res = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify(payload) }); // 發送請求
    const data = await res.json().catch(() => null); // 解析 JSON
    if (!data) throw new Error("SERVER_NOT_JSON"); // 非 JSON 視為異常
    return data?.data && typeof data.data === "object" ? { ...data, ...data.data } : data; // 回傳資料（相容 C# 包 data）
  };

  const handleSend = async () => { // 主流程：取得驗證信
    const id = normalize(memberIdInput?.value); // 讀帳號
    const inputEmail = normalizeEmail(emailInput?.value); // 讀郵件

    if (!id) { alert("請先輸入會員帳號"); memberIdInput?.focus(); return; } // 帳號必填
    if (!inputEmail) { alert(`會員帳號 ${id} 請輸入郵件帳號以進行驗證`); emailInput?.focus(); return; } // 郵件必填

    const left = getCooldownLeftMs(); // 檢查冷卻
    if (left > 0) { alert(`發送驗證信件需間隔一分鐘以上方可再次發送（剩餘約 ${Math.ceil(left / 1000)} 秒）`); return; } // 冷卻中提示

    setBusy(true); // 進入忙碌狀態
    try { // try 開始
      const r = await callApi({ memberid: id }); // 查狀態

      const code = String(r.code || "").trim().toUpperCase(); // 取狀態碼
      const dbEmail = normalizeEmail(r.memberemail || r.memberEmail || ""); // DB email
      const purview = String(r.purview || r.memberpurview || "").trim().toUpperCase(); // 權限
      const emailMatched = dbEmail !== "" && dbEmail === inputEmail; // email 是否匹配

      if (code === "MISSING_MEMBERID") { alert("請先輸入會員帳號"); memberIdInput?.focus(); return; } // 缺帳號
      if (code === "NO_ACCOUNT") { const go = confirm(`目前所輸入之會員帳號 ${id} 尚未註冊。\n\n按「確定」前往註冊頁面`); if (go) window.location.href = "../loginregister/loginregister.html"; return; } // 未註冊
      if (code === "NO_EMAIL") { alert(`會員帳號 ${id} 尚未填寫email，需要填寫email方可重設密碼`); return; } // 無 email
      if (code === "BANNED" || purview === "C") { alert(`帳號 ${id} 已遭停權，請聯繫阿偌亞客運客服中心 (03)495-9758`); return; } // 停權

      if (code === "NEED_ACTIVATE" || purview === "B") { // 停用需啟用
        if (!emailMatched) { alert(`會員帳號 ${id} 與所輸入之郵件不符`); return; } // email 不符
        const ok = confirm(`會員帳號 ${id} 目前為停用狀態，如需變更密碼需啟用帳號。\n\n按「確定」= 啟用帳號並寄送密碼重設信件`); // 啟用確認
        if (!ok) { alert("已取消啟用，帳號狀態未變更"); return; } // 取消提示

        const r2 = await callApi({ memberid: id, activate: true }); // 啟用請求
        const code2 = String(r2.code || "").trim().toUpperCase(); // 啟用回應碼
        const dbEmail2 = normalizeEmail(r2.memberemail || ""); // 啟用後 email

        if (code2 !== "ACTIVATED" && code2 !== "MAIL_SENT") { alert(`啟用失敗，請聯繫阿偌亞客運客服中心 (03)495-9758（code: ${code2 || "UNKNOWN"}）`); return; } // 啟用失敗

        setCooldownNow(); // 設定冷卻
        alert(`會員帳號 ${id} 已啟用，密碼重設信件已寄至會員帳號 ${id} 的email ${dbEmail2} 信箱中，請至郵件信箱中查看並更改密碼`); // 成功提示
        goParentLogin(); // 回登入頁
        return; // 結束
      }

      if (code === "MAIL_SENT" || code === "ACTIVATED") { // 正常可寄信
        if (!emailMatched) { alert(`會員帳號 ${id} 與所輸入之郵件不符`); return; } // email 不符
        setCooldownNow(); // 設定冷卻
        alert(`密碼重設信件已寄至會員帳號 ${id} 的email ${dbEmail} 信箱中，請至郵件信箱中查看並更改密碼`); // 成功提示
        goParentLogin(); // 回登入頁
        return; // 結束
      }

      alert(`系統忙碌中，，請聯繫阿偌亞客運客服中心 (03)495-9758（code: ${code || "UNKNOWN"}）`); // 未知狀態
    } catch (err) { // catch
      alert("系統連線失敗或回傳格式異常，，請聯繫阿偌亞客運客服中心 (03)495-9758"); // 例外提示
    } finally { // finally
      setBusy(false); // 結束忙碌狀態
    }
  };

  const init = () => { // 初始化綁定
    if (form) form.addEventListener("submit", (e) => e.preventDefault()); // 阻止表單刷新
    btnSendMail?.addEventListener("click", handleSend); // 點擊送出
    emailInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); handleSend(); } }); // Enter 送出
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); // 尚未 ready 就等 DOMContentLoaded
  else init(); // 已 ready 就直接 init
})();