/* ==========================================================================
[A 模組資訊]
檔案名稱：loginregister.js
作用頁面：loginregister.html
模組定位：註冊流程控制（前端驗證、送出註冊、成功後導向與狀態寫入）
輸入來源：
- DOM：#memberIdInput #memberNameInput #passwordInput #birthdayInput #emailInput #sexSelect #btnRegister
- 後端：loginregister.php（POST JSON）
輸出結果：
- alert / confirm 提示
- 註冊成功後可寫入 AuroraBusState（若存在）
- location.href 導向首頁
========================================================================== */

/* [概略流程]
1. 取得 DOM 與註冊按鈕事件
2. 前端檢查必填欄位與格式規則
3. birthday 正規化（YYYY/MM/DD）
4. email 可空：未填會 confirm
5. fetch(loginregister.php) 送出註冊資料
6. 依 code 顯示對應 alert
7. 註冊成功：confirm 決定是否直接進入系統（寫狀態）或回首頁維持登出
*/

"use strict"; // 嚴格模式

(function () { // IIFE 包裝避免污染全域
  function $(id) { return document.getElementById(id); } // 依 id 取 DOM

  function unitLenHalfWidthRule(s) { // 半形=1 全形/中文=2
    var str = String(s || ""); // 轉字串
    var n = 0; // 長度累計
    for (var i = 0; i < str.length; i++) { // 逐字計算
      var code = str.charCodeAt(i); // 取得字碼
      n += (code <= 0x7f) ? 1 : 2; // 半形 1 / 其他 2
    }
    return n; // 回傳加權長度
  }

  function isValidDate(y, m, d) { // 檢查日期合法
    var dt = new Date(y, m - 1, d); // 建立日期
    return dt.getFullYear() === y && (dt.getMonth() + 1) === m && dt.getDate() === d; // 比對回推一致
  }

  function normalizeBirthday(raw) { // 生日正規化 YYYY/MM/DD
    var s = String(raw || "").trim(); // 取值並 trim
    if (!s) return { ok: true, value: "" }; // 空值允許

    var m = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/); // 格式檢查
    if (!m) return { ok: false, value: "" }; // 格式不符

    var y = Number(m[1]); // 年
    var mo = Number(m[2]); // 月
    var d = Number(m[3]); // 日

    if (!isValidDate(y, mo, d)) return { ok: false, value: "" }; // 日期不合法

    var norm = String(y).padStart(4, "0") + "/" + String(mo).padStart(2, "0") + "/" + String(d).padStart(2, "0"); // 補零
    return { ok: true, value: norm }; // 回傳正規化結果
  }

  function isEmailFormat(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); } // email 基本格式
  function isAllowedEmailDomain(email) { // 限制網域
    var at = email.lastIndexOf("@"); // 找 @
    if (at < 0) return false; // 無 @
    var domain = email.slice(at + 1).toLowerCase(); // 取網域
    return (domain === "gmail.com" || domain === "yahoo.com" || domain === "yahoo.com.tw"); // 允許清單
  }

  function alertByCode(code) { // 依後端 code 顯示訊息
    switch (code) {
      case "MISSING_REQUIRED": alert("須填寫所有必填欄位"); break; // 必填缺漏
      case "INVALID_MEMBER_ID": alert("會員帳號須輸入6~12半形字元，限英文、數字或特殊符號，且不可輸入全形"); break; // 帳號格式錯
      case "MEMBER_ID_EXISTS": alert("目前輸入的會員帳號已有用戶使用"); break; // 帳號已存在
      case "INVALID_MEMBER_NAME": alert("會員名稱須輸入4~20半形字元，且不可輸入特殊符號或全形"); break; // 名稱格式錯
      case "INVALID_PASSWORD": alert("密碼須輸入8~20半形字元，限英文、數字或特殊符號，且不可輸入全形"); break; // 密碼格式錯
      case "INVALID_EMAIL": alert("目前輸入的信箱格式不正確"); break; // email 格式錯
      case "EMAIL_DOMAIN_NOT_ALLOWED": alert("信箱僅接受gmail及yahoo信箱"); break; // 網域不允許
      case "EMAIL_EXISTS": alert("目前輸入的信箱已有用戶使用"); break; // email 已存在
      case "INVALID_BIRTHDAY": alert("目前輸入的出生年月日格式錯誤"); break; // 生日格式錯
      default: alert("系統發生錯誤，請聯繫阿偌亞客運客服中心 (03)495-9758"); // 其他錯誤
    }
  }

  function getHomeUrl() { // 取得首頁 URL
    if (window.AuroraBusState && typeof window.AuroraBusState.getHomeUrl === "function") return window.AuroraBusState.getHomeUrl(); // 使用狀態工具
    return "../../aurorabus.html"; // fallback
  }

  document.addEventListener("DOMContentLoaded", function () { // DOM Ready
    var btnRegister = $("btnRegister"); // 註冊按鈕
    var memberIdInput = $("memberIdInput"); // 帳號
    var memberNameInput = $("memberNameInput"); // 名稱
    var passwordInput = $("passwordInput"); // 密碼
    var birthdayInput = $("birthdayInput"); // 生日
    var emailInput = $("emailInput"); // 郵件
    var sexSelect = $("sexSelect"); // 性別

    if (!btnRegister) return; // 防呆：找不到按鈕就不綁定

    var HALF_WIDTH_PRINTABLE_6_12 = /^[\x21-\x7E]{6,12}$/; // 帳號規則（不含空白）
    var HALF_WIDTH_PRINTABLE_8_20 = /^[\x21-\x7E]{8,20}$/; // 密碼規則（不含空白）
    var NAME_ALLOWED = /^[\u4e00-\u9fffA-Za-z0-9 ]+$/; // 名稱允許字元（不含符號）

    var togglePwdBtn = document.getElementById("togglePwdBtn"); // 顯示密碼按鈕
    var pwdInput = document.getElementById("passwordInput"); // 密碼欄位

    if (togglePwdBtn && pwdInput) { // 存在才綁定
      togglePwdBtn.addEventListener("click", function () { // 顯示/隱藏密碼
        var show = pwdInput.type === "password"; // 判斷是否顯示
        pwdInput.type = show ? "text" : "password"; // 切換 type
        togglePwdBtn.setAttribute("aria-pressed", show ? "true" : "false"); // aria 狀態
      });
    }

    btnRegister.addEventListener("click", function () { // 點擊註冊
      var memberID = String(memberIdInput && memberIdInput.value ? memberIdInput.value : "").trim(); // 取帳號
      var membername = String(memberNameInput && memberNameInput.value ? memberNameInput.value : "").trim(); // 取名稱
      var memberpassword = String(passwordInput && passwordInput.value ? passwordInput.value : ""); // 取密碼
      var memberemail = String(emailInput && emailInput.value ? emailInput.value : "").trim(); // 取郵件
      var memberbirthdayRaw = String(birthdayInput && birthdayInput.value ? birthdayInput.value : "").trim(); // 取生日
      var membersex = String(sexSelect && sexSelect.value ? sexSelect.value : "").trim(); // 取性別

      if (!memberID || !membername || !memberpassword || !membersex) { alert("須填寫所有必填欄位"); return; } // 必填檢查
      if (!HALF_WIDTH_PRINTABLE_6_12.test(memberID)) { alert("會員帳號須輸入6~12半形字元，限英文、數字或特殊符號，且不可輸入全形"); return; } // 帳號格式
      if (!NAME_ALLOWED.test(membername)) { alert("會員名稱須輸入4~20半形字元，且不可輸入特殊符號或全形"); return; } // 名稱字元
      var nameLen = unitLenHalfWidthRule(membername); // 名稱加權長度
      if (nameLen < 4 || nameLen > 20) { alert("會員名稱須輸入4~20半形字元，且不可輸入特殊符號或全形"); return; } // 名稱長度
      if (!HALF_WIDTH_PRINTABLE_8_20.test(memberpassword)) { alert("密碼須輸入8~20半形字元，限英文、數字或特殊符號，且不可輸入全形"); return; } // 密碼格式

      var birthday = normalizeBirthday(memberbirthdayRaw); // 生日正規化
      if (!birthday.ok) { alert("目前輸入的出生年月日格式錯誤，須為YYYY-MM-DD"); return; } // 生日不合法
      if (birthday.value && birthdayInput) birthdayInput.value = birthday.value; // 回寫補零格式

      if (!memberemail) { // email 空值處理
        var ok = confirm("當前檢測到未填寫email，email後續可接收後續訂票通知及重設密碼\n按確定繼續註冊，按取消停留在此頁面"); // 二選一
        if (!ok) return; // 取消就停留
      } else { // email 有填才檢查
        if (!isEmailFormat(memberemail)) { alert("目前輸入的信箱格式不正確"); return; } // email 格式
        if (!isAllowedEmailDomain(memberemail)) { alert("信箱僅接受gmail及yahoo信箱"); return; } // 網域限制
      }

      btnRegister.disabled = true; // 避免連點

      fetch("loginregister.php", { // 呼叫註冊端點
        method: "POST", // POST
        headers: { "Content-Type": "application/json; charset=utf-8" }, // JSON header
        body: JSON.stringify({ action: "register", memberID: memberID, membername: membername, memberpassword: memberpassword, memberemail: memberemail, memberbirthday: birthday.value, membersex: membersex }) // payload
      })
      .then(function (resp) { return resp.json(); }) // 解析 JSON
      .then(function (data) { // 處理回應
        if (!data || typeof data !== "object") { alert("系統發生錯誤，請聯繫阿偌亞客運客服中心 (03)495-9758"); return; } // 非物件回應
        if (!data.success) { alertByCode(String(data.code || "")); return; } // 註冊失敗

        alert("會員已成功註冊"); // 註冊成功提示

        var goLogin = confirm("按下確定直接進入系統，按取消返回首頁並維持登出狀態，但仍為註冊成功"); // 是否直接進入系統
        if (!goLogin) { location.href = getHomeUrl(); return; } // 不進入就回首頁

        if (window.AuroraBusState && typeof window.AuroraBusState.loginAs === "function") { // 狀態工具存在才寫入
          window.AuroraBusState.loginAs({ type: "member", id: memberID, name: membername, purview: "A", avatarUrl: "", profile: { email: memberemail || "", birthday: birthday.value || "", sex: membersex || "" } }); // 建立登入狀態
        }

        alert("大頭貼圖像更改及註冊時未填寫之資料均可點選彈出式選單中之帳戶名稱前往會員管理系統變更"); // 後續指引
        location.href = getHomeUrl(); // 回首頁
      })
      .catch(function () { alert("系統忙碌中，請聯繫阿偌亞客運客服中心 (03)495-9758"); }) // 連線失敗
      .finally(function () { btnRegister.disabled = false; }); // 還原按鈕
    });
  });
})();