/* ==========================================================================
[A 模組註解]
檔案名稱：login.js
用途：登入頁互動控制（會員/員工切換、顯示密碼、送出登入、登入後導向、返回規則）
輸入：
- 使用者輸入：#accountInput #passwordInput
- 使用者操作：#tabMember #tabEmployee #togglePwdBtn #gobackBtn
- 後端端點：login.php（POST JSON）
輸出：
- alert 提示登入結果
- AuroraBusState 寫入登入狀態
- location.replace 導向（優先 loginRedirect，否則回首頁）
概略流程：
1) 初始化 DOM 參照、預設 activeType=member
2) 切換 tab → 切換 actions 區塊 + 清空輸入
3) 顯示/隱藏密碼
4) submit → 呼叫 login.php → 成功寫入狀態 → 導向
5) 會員停用 → confirm 啟用 → 呼叫 enableMember → 成功後登入
6) 左箭頭返回：同源 referrer 優先；若上一頁為受保護頁則回首頁並重置狀態
========================================================================== */

"use strict"; // 嚴格模式

document.addEventListener("DOMContentLoaded", () => { // 入口：DOM ready
  const S = () => window.AuroraBusState; // 取全域狀態工具
  const $id = (id) => document.getElementById(id); // DOM 快捷

  const tabMember = $id("tabMember"); // DOM：會員 tab
  const tabEmployee = $id("tabEmployee"); // DOM：員工 tab
  const loginForm = $id("loginForm"); // DOM：表單
  const accountInput = $id("accountInput"); // DOM：帳號
  const passwordInput = $id("passwordInput"); // DOM：密碼
  const togglePwdBtn = $id("togglePwdBtn"); // DOM：顯示密碼按鈕
  const memberActions = $id("memberActions"); // DOM：會員操作列
  const employeeActions = $id("employeeActions"); // DOM：員工操作列
  const gobackBtn = $id("gobackBtn"); // DOM：返回鍵

  let activeType = "member"; // 狀態：目前登入類型

  function setActive(type) { // 切換入口（會員/員工）
    activeType = type === "employee" ? "employee" : "member"; // 正規化輸入
    const isMember = activeType === "member"; // 會員判斷

    tabMember?.classList.toggle("is-active", isMember); // UI：tab 樣式
    tabEmployee?.classList.toggle("is-active", !isMember); // UI：tab 樣式
    tabMember?.setAttribute("aria-selected", isMember ? "true" : "false"); // 無障礙狀態
    tabEmployee?.setAttribute("aria-selected", !isMember ? "true" : "false"); // 無障礙狀態

    memberActions?.classList.toggle("is-hidden", !isMember); // UI：會員按鈕列
    employeeActions?.classList.toggle("is-hidden", isMember); // UI：員工按鈕列

    if (accountInput) accountInput.value = ""; // 清空帳號
    if (passwordInput) passwordInput.value = ""; // 清空密碼
    setTimeout(() => accountInput?.focus(), 0); // 焦點回帳號
  }

  tabMember?.addEventListener("click", (e) => { e.preventDefault(); setActive("member"); }); // 點會員入口
  tabEmployee?.addEventListener("click", (e) => { e.preventDefault(); setActive("employee"); }); // 點員工入口

  togglePwdBtn?.addEventListener("click", (e) => { // 顯示/隱藏密碼
    e.preventDefault(); // 防止預設
    if (!passwordInput) return; // 防呆：無欄位
    const willShow = passwordInput.type === "password"; // 判斷是否要顯示
    passwordInput.type = willShow ? "text" : "password"; // 切換 input type
    togglePwdBtn.setAttribute("aria-pressed", willShow ? "true" : "false"); // 無障礙狀態
  });

  function getRedirectUrl() { // 取得登入後導向
    const r = sessionStorage.getItem("loginRedirect"); // 讀暫存導向
    return r ? String(r) : ""; // 回傳字串
  }
  function clearRedirect() { // 清除登入導向
    try { sessionStorage.removeItem("loginRedirect"); } catch {} // 容錯清除
  }
  function goHome() { // 回首頁
    if (S()) location.replace(S().getHomeUrl()); // 有狀態用狀態首頁
    else location.replace("../aurorabus.html"); // 無狀態回預設首頁
  }

  function isProtectedUrl(u) { // 判斷是否為受保護頁
    const s = String(u || "").toLowerCase(); // 轉小寫字串
    return s.includes("/ahptts/") || s.includes("/apts/"); // APTS/AHPTTS 視為受保護
  }

  gobackBtn?.addEventListener("click", (e) => { // 左箭頭返回規則
    e.preventDefault(); // 防止預設
    clearRedirect(); // 一律清掉 redirect

    const sameOriginRef = (() => { // 是否同源 referrer
      try {
        if (!document.referrer) return false; // 無 referrer 視為否
        const u = new URL(document.referrer); // 解析 referrer
        return u.origin === location.origin; // 比對同源
      } catch { return false; } // 解析失敗視為否
    })();

    if (sameOriginRef) { // 同源才允許回上一頁
      if (isProtectedUrl(document.referrer)) { // 上一頁是受保護頁
        if (S()) S().resetState(); // 重置狀態避免殘留
        goHome(); // 回首頁
        return; // 結束
      }
      if (history.length > 1) { // 瀏覽歷史可回退
        history.back(); // 回上一頁
        return; // 結束
      }
    }

    if (S()) S().resetState(); // 非同源或無歷史 → 重置狀態
    goHome(); // 回首頁
  });

  function goAfterLogin() { // 登入後導向
    const redirect = getRedirectUrl(); // 讀 redirect
    if (redirect) { // 若存在導向
      clearRedirect(); // 清除導向
      location.replace(redirect); // 前往導向頁
      return; // 結束
    }
    goHome(); // 否則回首頁
  }

  function apiUrl() { // 組 API URL
    return new URL("login.php", location.href).href; // 同層 login.php
  }

  async function postJSON(payload) { // POST JSON 工具
    const res = await fetch(apiUrl(), { // 呼叫後端
      method: "POST", // POST
      headers: { "Content-Type": "application/json; charset=utf-8" }, // JSON header
      body: JSON.stringify(payload), // 送出 payload
      cache: "no-store" // 禁快取
    });

    const json = await res.json().catch(() => null); // 解析 JSON
    if (!json) throw new Error("回應值非為 JSON"); // 防呆：非 JSON
    return json; // 回傳結果
  }

  function buildLoginPayload({ action, type, idValue, password }) { // 組登入 payload
    const key = type === "employee" ? "employeeID" : "memberID"; // 依身份選 key
    return { action, type, [key]: idValue, account: idValue, password }; // account 保留相容欄位
  }

  async function doLogin() { // 執行登入
    const idValue = String(accountInput?.value || "").trim(); // 取帳號
    const password = String(passwordInput?.value || ""); // 取密碼

    if (!idValue || !password) { // 防呆：必填
      alert("請輸入帳號與密碼"); // 提示
      return; // 結束
    }

    if (S()) { // 若有狀態容器
      const st = S().getState(); // 取目前狀態
      if (st.auth?.isLogin && st.auth?.type !== activeType) { // 已登入但身份不同
        S().resetState(); // 先清狀態避免混淆
      }
    }

    try { // 例外處理：開始
      const result = await postJSON(buildLoginPayload({ action: "login", type: activeType, idValue, password })); // 呼叫登入

      if (result?.success) { // 登入成功
        if (S()) S().loginAs(result.data || {}); // 寫入登入狀態
        alert((activeType === "employee" ? "員工 " : "會員 ") + (result.data?.name || idValue) + " 登入成功"); // 成功提示
        goAfterLogin(); // 導向
        return; // 結束
      }

      if (result?.code === "MEMBER_DISABLED") { // 會員停權（C）
        alert("您輸入的帳號已遭停權，請聯繫阿偌亞客運客服中心 (03)495-9758"); // 停權提示
        return; // 結束
      }

      if (result?.code === "MEMBER_BANNED") { // 會員停用（B）
        const ok = confirm(`${result.message || (idValue + " 目前屬於停用狀態'")}\n\n是否啟用並直接登入？`); // 啟用確認
        if (!ok) return; // 取消就結束

        const r2 = await postJSON(buildLoginPayload({ action: "enableMember", type: "member", idValue, password })); // 呼叫啟用
        if (r2?.success) { // 啟用成功
          if (S()) S().loginAs(r2.data || { type: "member", ID: idValue, name: "", purview: "A" }); // 寫入狀態
          alert("會員 " + (r2.data?.name || idValue) + " 成功啟用，即將登入網頁"); // 提示
          goAfterLogin(); // 導向
          return; // 結束
        }

        alert(r2?.message || "無法啟用會員，請聯繫阿偌亞客運客服中心 (03)495-9758"); // 啟用失敗提示
        return; // 結束
      }

      if (result?.code === "EMPLOYEE_DISABLED") { // 員工停權（D）
        alert("您輸入的帳號已遭停權，請聯繫阿偌亞客運客服中心 (03)495-9758"); // 停權提示
        return; // 結束
      }

      alert(result?.message || "輸入的帳號或密碼錯誤"); // 一般失敗提示
    } catch (err) { // 例外處理：失敗
      console.error(err); // 印錯誤
      alert("系統發生問題，請聯繫阿偌亞客運客服中心 (03)495-9758"); // UI 提示
    }
  }

  loginForm?.addEventListener("submit", (e) => { // 表單送出
    e.preventDefault(); // 阻止預設提交
    doLogin(); // 改走 fetch 登入
  });

  setActive("member"); // 預設開啟會員入口
});