/* ==========================================================================
[A 模組資訊]
檔案名稱：loginregister.js
作用頁面：loginregister.html
模組定位：註冊流程控制（前端驗證、送出註冊、成功後導向與狀態寫入）
========================================================================== */

"use strict";

(function () {
  function $(id) { return document.getElementById(id); }

  function unitLenHalfWidthRule(s) {
    var str = String(s || "");
    var n = 0;
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      n += (code <= 0x7f) ? 1 : 2;
    }
    return n;
  }

  function isValidDate(y, m, d) {
    var dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && (dt.getMonth() + 1) === m && dt.getDate() === d;
  }

  function normalizeBirthday(raw) {
    var s = String(raw || "").trim();
    if (!s) return { ok: true, value: "" };

    var m = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
    if (!m) return { ok: false, value: "" };

    var y = Number(m[1]);
    var mo = Number(m[2]);
    var d = Number(m[3]);

    if (!isValidDate(y, mo, d)) return { ok: false, value: "" };

    var norm = String(y).padStart(4, "0") + "/" + String(mo).padStart(2, "0") + "/" + String(d).padStart(2, "0");
    return { ok: true, value: norm };
  }

  function isEmailFormat(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function isAllowedEmailDomain(email) {
    var at = email.lastIndexOf("@");
    if (at < 0) return false;
    var domain = email.slice(at + 1).toLowerCase();
    return (domain === "gmail.com" || domain === "yahoo.com" || domain === "yahoo.com.tw");
  }

  function alertByCode(code) {
    switch (code) {
      case "MISSING_REQUIRED": alert("須填寫所有必填欄位"); break;
      case "INVALID_MEMBER_ID": alert("會員帳號須輸入6~12半形字元，限英文、數字或特殊符號，且不可輸入全形"); break;
      case "MEMBER_ID_EXISTS": alert("目前輸入的會員帳號已有用戶使用"); break;
      case "INVALID_MEMBER_NAME": alert("會員名稱須輸入4~20半形字元，且不可輸入特殊符號或全形"); break;
      case "INVALID_PASSWORD": alert("密碼須輸入8~20半形字元，限英文、數字或特殊符號，且不可輸入全形"); break;
      case "INVALID_EMAIL": alert("目前輸入的信箱格式不正確"); break;
      case "EMAIL_DOMAIN_NOT_ALLOWED": alert("信箱僅接受gmail及yahoo信箱"); break;
      case "EMAIL_EXISTS": alert("目前輸入的信箱已有用戶使用"); break;
      case "INVALID_BIRTHDAY": alert("目前輸入的出生年月日格式錯誤"); break;
      case "INVALID_MEMBER_AGREE": alert("會員條款狀態錯誤"); break;
      default: alert("系統發生錯誤，請聯繫阿偌亞客運客服中心 (03)495-9758");
    }
  }

  function getHomeUrl() {
    if (window.AuroraBusState && typeof window.AuroraBusState.getHomeUrl === "function") {
      return window.AuroraBusState.getHomeUrl();
    }
    return "../../aurorabus.html";
  }

  document.addEventListener("DOMContentLoaded", function () {
    var btnRegister = $("btnRegister");
    var memberIdInput = $("memberIdInput");
    var memberNameInput = $("memberNameInput");
    var passwordInput = $("passwordInput");
    var birthdayInput = $("birthdayInput");
    var emailInput = $("emailInput");
    var sexSelect = $("sexSelect");

    if (!btnRegister) return;

    var HALF_WIDTH_PRINTABLE_6_12 = /^[\x21-\x7E]{6,12}$/;
    var HALF_WIDTH_PRINTABLE_8_20 = /^[\x21-\x7E]{8,20}$/;
    var NAME_ALLOWED = /^[\u4e00-\u9fffA-Za-z0-9 ]+$/;

    var togglePwdBtn = document.getElementById("togglePwdBtn");
    var pwdInput = document.getElementById("passwordInput");

    if (togglePwdBtn && pwdInput) {
      togglePwdBtn.addEventListener("click", function () {
        var show = pwdInput.type === "password";
        pwdInput.type = show ? "text" : "password";
        togglePwdBtn.setAttribute("aria-pressed", show ? "true" : "false");
      });
    }

    btnRegister.addEventListener("click", function () {
      var memberID = String(memberIdInput && memberIdInput.value ? memberIdInput.value : "").trim();
      var membername = String(memberNameInput && memberNameInput.value ? memberNameInput.value : "").trim();
      var memberpassword = String(passwordInput && passwordInput.value ? passwordInput.value : "");
      var memberemail = String(emailInput && emailInput.value ? emailInput.value : "").trim();
      var memberbirthdayRaw = String(birthdayInput && birthdayInput.value ? birthdayInput.value : "").trim();
      var membersex = String(sexSelect && sexSelect.value ? sexSelect.value : "").trim();
      var memberagree = "No";

      if (!memberID || !membername || !memberpassword || !membersex) { alert("須填寫所有必填欄位"); return; }
      if (!HALF_WIDTH_PRINTABLE_6_12.test(memberID)) { alert("會員帳號須輸入6~12半形字元，限英文、數字或特殊符號，且不可輸入全形"); return; }
      if (!NAME_ALLOWED.test(membername)) { alert("會員名稱須輸入4~20半形字元，且不可輸入特殊符號或全形"); return; }

      var nameLen = unitLenHalfWidthRule(membername);
      if (nameLen < 4 || nameLen > 20) { alert("會員名稱須輸入4~20半形字元，且不可輸入特殊符號或全形"); return; }
      if (!HALF_WIDTH_PRINTABLE_8_20.test(memberpassword)) { alert("密碼須輸入8~20半形字元，限英文、數字或特殊符號，且不可輸入全形"); return; }

      var birthday = normalizeBirthday(memberbirthdayRaw);
      if (!birthday.ok) { alert("目前輸入的出生年月日格式錯誤，須為YYYY/MM/DD"); return; }
      if (birthday.value && birthdayInput) birthdayInput.value = birthday.value;

      if (!memberemail) {
        var ok = confirm("當前檢測到未填寫email，email後續可接收後續訂票通知及重設密碼\n按確定繼續註冊，按取消停留在此頁面");
        if (!ok) return;
      } else {
        if (!isEmailFormat(memberemail)) { alert("目前輸入的信箱格式不正確"); return; }
        if (!isAllowedEmailDomain(memberemail)) { alert("信箱僅接受gmail及yahoo信箱"); return; }
      }

      btnRegister.disabled = true;

      fetch("loginregister.php", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          action: "register",
          memberID: memberID,
          membername: membername,
          memberpassword: memberpassword,
          memberemail: memberemail,
          memberbirthday: birthday.value,
          membersex: membersex,
          memberagree: memberagree
        })
      })
      .then(function (resp) { return resp.json(); })
      .then(function (data) {
        data = (data && typeof data === "object" && data.data && typeof data.data === "object") ? { ...data, ...data.data } : data;
        if (!data || typeof data !== "object") {
          alert("系統發生錯誤，請聯繫阿偌亞客運客服中心 (03)495-9758");
          return;
        }

        if (!data.success) {
          alertByCode(String(data.code || ""));
          return;
        }

        alert("會員已成功註冊");

        var goLogin = confirm("按下確定直接進入系統，按取消返回首頁並維持登出狀態，但仍為註冊成功");
        if (!goLogin) {
          location.href = getHomeUrl();
          return;
        }

        if (window.AuroraBusState && typeof window.AuroraBusState.loginAs === "function") {
          window.AuroraBusState.loginAs({
            type: "member",
            ID: memberID,
            name: membername,
            purview: "A",
            avatarUrl: "",
            profile: {
              email: memberemail || "",
              birthday: birthday.value || "",
              sex: membersex || "",
              memberagree: memberagree,
              memberagreetime: ""
            }
          });
        }

        alert("大頭貼圖像更改及註冊時未填寫之資料均可點選彈出式選單中之帳戶名稱前往會員管理系統變更");
        location.href = getHomeUrl();
      })
      .catch(function () {
        alert("系統忙碌中，請聯繫阿偌亞客運客服中心 (03)495-9758");
      })
      .finally(function () {
        btnRegister.disabled = false;
      });
    });
  });
})();