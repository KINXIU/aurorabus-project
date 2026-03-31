/* ==========================================================================
[A 模組註解]
檔案名稱：login.js
用途：登入頁互動控制（會員/員工切換、顯示密碼、送出登入、登入後導向、返回規則）
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const S = () => window.AuroraBusState;
  const $id = (id) => document.getElementById(id);

  const tabMember = $id("tabMember");
  const tabEmployee = $id("tabEmployee");
  const loginForm = $id("loginForm");
  const accountInput = $id("accountInput");
  const passwordInput = $id("passwordInput");
  const togglePwdBtn = $id("togglePwdBtn");
  const memberActions = $id("memberActions");
  const employeeActions = $id("employeeActions");
  const gobackBtn = $id("gobackBtn");

  let activeType = "member";

  function setActive(type) {
    activeType = type === "employee" ? "employee" : "member";
    const isMember = activeType === "member";

    tabMember?.classList.toggle("is-active", isMember);
    tabEmployee?.classList.toggle("is-active", !isMember);
    tabMember?.setAttribute("aria-selected", isMember ? "true" : "false");
    tabEmployee?.setAttribute("aria-selected", !isMember ? "true" : "false");

    memberActions?.classList.toggle("is-hidden", !isMember);
    employeeActions?.classList.toggle("is-hidden", isMember);

    if (accountInput) accountInput.value = "";
    if (passwordInput) passwordInput.value = "";
    setTimeout(() => accountInput?.focus(), 0);
  }

  tabMember?.addEventListener("click", (e) => { e.preventDefault(); setActive("member"); });
  tabEmployee?.addEventListener("click", (e) => { e.preventDefault(); setActive("employee"); });

  togglePwdBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    if (!passwordInput) return;
    const willShow = passwordInput.type === "password";
    passwordInput.type = willShow ? "text" : "password";
    togglePwdBtn.setAttribute("aria-pressed", willShow ? "true" : "false");
  });

  function getRedirectUrl() {
    const r = sessionStorage.getItem("loginRedirect");
    return r ? String(r) : "";
  }

  function clearRedirect() {
    try { sessionStorage.removeItem("loginRedirect"); } catch {}
  }

  function goHome() {
    if (S()) location.replace(S().getHomeUrl());
    else location.replace("../aurorabus.html");
  }

  function isProtectedUrl(u) {
    const s = String(u || "").toLowerCase();
    return s.includes("/ahptts/") || s.includes("/apts/");
  }

  gobackBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    clearRedirect();

    const sameOriginRef = (() => {
      try {
        if (!document.referrer) return false;
        const u = new URL(document.referrer);
        return u.origin === location.origin;
      } catch {
        return false;
      }
    })();

    if (sameOriginRef) {
      if (isProtectedUrl(document.referrer)) {
        if (S()) S().resetState();
        goHome();
        return;
      }
      if (history.length > 1) {
        history.back();
        return;
      }
    }

    if (S()) S().resetState();
    goHome();
  });

  function goAfterLogin() {
    const redirect = getRedirectUrl();
    if (redirect) {
      clearRedirect();
      location.replace(redirect);
      return;
    }
    goHome();
  }

  function apiUrl() {
    return new URL("login.php", location.href).href;
  }

  async function postJSON(payload) {
    const res = await fetch(apiUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
      cache: "no-store"
    });

    const json = await res.json().catch(() => null);
    if (!json) throw new Error("回應值非為 JSON");

    const wrapped = json?.data && typeof json.data === "object"
      ? { ...json, data: json.data }
      : { ...json, data: json };

    return wrapped;
  }

  function buildLoginPayload({ action, type, idValue, password }) {
    const key = type === "employee" ? "employeeID" : "memberID";
    return { action, type, [key]: idValue, account: idValue, password };
  }

  function buildStatePayload(payload, fallbackId) {
    const p = payload || {};
    if (p.type === "member") {
      p.profile = Object.assign({}, p.profile || {}, {
        email: p.email || "",
        birthday: p.birthday || "",
        sex: p.sex || "",
        memberagree: p.memberagree || "No",
        memberagreetime: p.memberagreetime || ""
      });
      if (!p.ID && fallbackId) p.ID = fallbackId;
    }
    return p;
  }

  async function doLogin() {
    const idValue = String(accountInput?.value || "").trim();
    const password = String(passwordInput?.value || "");

    if (!idValue || !password) {
      alert("請輸入帳號與密碼");
      return;
    }

    if (S()) {
      const st = S().getState();
      if (st.auth?.isLogin && st.auth?.type !== activeType) {
        S().resetState();
      }
    }

    try {
      const result = await postJSON(buildLoginPayload({ action: "login", type: activeType, idValue, password }));

      if (result?.success) {
        if (S()) {
          S().loginAs(buildStatePayload(result.data || {}, idValue));
        }
        alert((activeType === "employee" ? "員工 " : "會員 ") + (result.data?.name || idValue) + " 登入成功");
        goAfterLogin();
        return;
      }

      if (result?.code === "MEMBER_DISABLED") {
        alert("您輸入的帳號已遭停權，請聯繫阿偌亞客運客服中心 (03)495-9758");
        return;
      }

      if (result?.code === "MEMBER_BANNED") {
        const ok = confirm(`${result.message || (idValue + " 目前屬於停用狀態")}\n\n是否啟用並直接登入？`);
        if (!ok) return;

        const r2 = await postJSON(buildLoginPayload({ action: "enableMember", type: "member", idValue, password }));
        if (r2?.success) {
          if (S()) {
            S().loginAs(buildStatePayload(r2.data || { type: "member", ID: idValue, name: "", purview: "A" }, idValue));
          }
          alert("會員 " + (r2.data?.name || idValue) + " 成功啟用，即將登入網頁");
          goAfterLogin();
          return;
        }

        alert(r2?.message || "無法啟用會員，請聯繫阿偌亞客運客服中心 (03)495-9758");
        return;
      }

      if (result?.code === "EMPLOYEE_DISABLED") {
        alert("您輸入的帳號已遭停權，請聯繫阿偌亞客運客服中心 (03)495-9758");
        return;
      }

      alert(result?.message || "輸入的帳號或密碼錯誤");
    } catch (err) {
      console.error(err);
      alert("系統發生問題，請聯繫阿偌亞客運客服中心 (03)495-9758");
    }
  }

  loginForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    doLogin();
  });

  setActive("member");
});