/* ==========================================================================
   member.js（重寫分離版）
   職責：
   1) 會員資料載入 / 編輯 / 儲存
   2) 會員條款同意
   3) 密碼 modal：變更密碼 / 停用 / 刪除 / Gmail驗證
   4) 未儲存離頁攔截
   5) 僅控制 btnChangeAvatar 是否可按，不處理大頭貼上傳流程
   ========================================================================== */

(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  window.MemberPageState = window.MemberPageState || {
    externalChanged: false,
  };

  const isASCII_8_20 = (s) => /^[!-~]{8,20}$/.test(String(s || ""));
  const normalizeSex = (s) => (s === "女" ? "女" : "男");
  const NAME_ALLOWED = /^[一-鿿A-Za-z0-9 ]+$/;

  const unitLenHalfWidthRule = (s) => {
    const str = String(s || "");
    let n = 0;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      n += code <= 0x7f ? 1 : 2;
    }
    return n;
  };

  const isValidDate = (y, m, d) => {
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() + 1 === m && dt.getDate() === d;
  };

  const normalizeBirthdayDash = (raw) => {
    const s = String(raw || "").trim();
    if (!s) return { ok: true, value: "" };

    const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) return { ok: false, value: "" };

    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);

    if (!isValidDate(y, mo, d)) return { ok: false, value: "" };

    return {
      ok: true,
      value: `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`
    };
  };

  const formatDateToInput = (dbDate) => {
    if (!dbDate) return "";
    return String(dbDate).trim();
  };

  const toDbDate = (inputDate) => {
    const s = String(inputDate || "").trim();
    return s === "" ? "" : s;
  };

  const getLevelPrefix = () => {
    const lv = document.body?.getAttribute("data-level");
    if (lv === "2") return "../";
    if (lv === "1") return "./";
    return "../";
  };

  const gotoLogin = () => {
    const pre = getLevelPrefix();
    window.location.href = `${pre}login/login.html`;
  };

  const api = async (payload) => {
    const res = await fetch("member.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => null);
    if (!data) {
      return {
        ok: false,
        message: "後端回傳格式錯誤，請聯繫阿偌亞客運客服中心 (03)495-9758"
      };
    }

    return data?.data && typeof data.data === "object"
      ? { ...data, ...data.data }
      : data;
  };

  const st = AuroraBusState.getState();
  const auth = st?.auth || {};
  const memberID = String(auth.ID || auth.memberID || "").trim();

  if (!(auth?.isLogin === true && auth?.type === "member" && memberID)) {
    alert("需登入會員帳號方可進入此頁面");
    gotoLogin();
    return;
  }

  const elTitleName = $("memberTitleName");
  const elName = $("memberName");
  const elBirthday = $("memberBirthday");
  const elSex = $("memberSex");
  const elMembergmail = $("membergmail");

  const btnSave = $("btnSave");
  const btnEdit = $("btnEdit");

  const btnChangePwd = $("btnChangePwd");
  const btnChangeAvatar = $("btnChangeAvatar");
  const btnDisableAccount = $("btnDisableAccount");
  const btnDeleteAccount = $("btnDeleteAccount");

  const btnLogout = $("btnlogout");

  const memberTermsFrame = $("memberTermsFrame");
  const btnAgreeTerms = $("btnAgreeTerms");
  const memberAgreeResult = $("memberAgreeResult");

  const memberPwdModal = $("memberPwdModal");
  const memberPwdTitle = $("memberPwdTitle");
  const memberPwdDesc = $("memberPwdDesc");

  const memberPwdCurrent = $("memberPwdCurrent");
  const memberPwdNew = $("memberPwdNew");
  const memberPwdCurrentGroup = memberPwdCurrent?.closest(".member-modal__group") || null;
  const memberPwdNewGroup = $("memberPwdNewGroup");

  const btnToggleMemberPwdCurrent = $("btnToggleMemberPwdCurrent");
  const btnToggleMemberPwdNew = $("btnToggleMemberPwdNew");
  const btnConfirmMemberPwdModal = $("btnConfirmMemberPwdModal");
  const btnCancelMemberPwdModal = $("btnCancelMemberPwdModal");
  const btnCloseMemberPwdModal = $("btnCloseMemberPwdModal");

  let memberPwdResolver = null;

  let isEditing = false;
  let currentMemberAgree = "No";
  let pendingLeaveAction = null;

  let original = {
    name: "",
    birthday: "",
    sex: "男",
    membergmail: "",
    memberagree: "No",
    memberagreetime: ""
  };

  const setTitle = (name) => {
    if (!elTitleName) return;
    const v = String(name || "").trim();
    elTitleName.textContent = v === "" ? "user" : v;
  };

  const syncStateName = (newName) => {
    const s2 = AuroraBusState.getState();
    if (!s2?.auth) return;
    s2.auth.name = newName;
    s2.auth.membername = newName;
    AuroraBusState.setState(s2);
  };

  const syncProfileState = ({ membergmail, birthday, sex }) => {
    const s2 = AuroraBusState.getState();
    if (!s2?.auth) return;

    s2.profile = Object.assign({}, s2.profile || {}, {
      membergmail: String(membergmail || ""),
      birthday: String(birthday || ""),
      sex: String(sex || "")
    });

    AuroraBusState.setState(s2);
  };

  const syncAgreeState = (agree, agreeTime) => {
    const s2 = AuroraBusState.getState();
    if (!s2?.auth) return;

    s2.auth.memberagree = agree;
    s2.auth.memberagreetime = agreeTime;

    s2.profile = Object.assign({}, s2.profile || {}, {
      memberagree: agree,
      memberagreetime: agreeTime
    });

    AuroraBusState.setState(s2);
  };

  const readCurrentForm = () => ({
    name: String(elName?.value || "").trim(),
    birthday: String(elBirthday?.value || "").trim(),
    sex: normalizeSex(elSex?.value),
    membergmail: String(elMembergmail?.value || "").trim(),
  });

  const formChanged = () => {
    const cur = readCurrentForm();
    return (
      cur.name !== original.name ||
      cur.birthday !== original.birthday ||
      cur.sex !== original.sex ||
      cur.membergmail !== original.membergmail
    );
  };

  const hasPendingEditSession = () => isEditing === true;

  const setEditing = (on) => {
    isEditing = !!on;

    if (elName) elName.disabled = !isEditing;
    if (elBirthday) elBirthday.disabled = !isEditing;
    if (elSex) elSex.disabled = !isEditing;
    if (elMembergmail) elMembergmail.disabled = !isEditing;

    const lock = !isEditing;
    if (btnChangePwd) btnChangePwd.disabled = lock;
    if (btnChangeAvatar) btnChangeAvatar.disabled = lock;
    if (btnDisableAccount) btnDisableAccount.disabled = lock;
    if (btnDeleteAccount) btnDeleteAccount.disabled = lock;

    if (btnEdit) btnEdit.disabled = isEditing;
    if (btnSave) btnSave.disabled = !isEditing;
  };

  const revertForm = () => {
    if (elName) elName.value = original.name;
    if (elBirthday) elBirthday.value = original.birthday;
    if (elSex) elSex.value = original.sex;
    if (elMembergmail) elMembergmail.value = original.membergmail;
    setTitle(original.name);
    window.MemberPageState.externalChanged = false;
    setEditing(false);
  };

  const confirmLeaveWithoutSave = () => {
    if (!hasPendingEditSession()) return true;
    return confirm("當前會員資料尚未儲存變更\n按【確定】即跳離此頁面，不變更任何資料\n按【取消】繼續變更會員資料");
  };

  const continuePendingAction = () => {
    if (!pendingLeaveAction) return;
    const action = pendingLeaveAction;
    pendingLeaveAction = null;
    action();
  };

  const tryLeave = (leaveAction) => {
    if (!hasPendingEditSession()) {
      leaveAction();
      return;
    }

    pendingLeaveAction = leaveAction;

    if (confirmLeaveWithoutSave()) {
      revertForm();
      continuePendingAction();
      return;
    }

    pendingLeaveAction = null;
  };

  const formatAgreeText = (memberName, agreeTime) => {
    const safeName = String(memberName || "").trim() || "會員";
    const safeTime = String(agreeTime || "").trim();
    if (!safeTime) return "";
    return `會員${safeName}已於${safeTime}同意會員條款`;
  };

  const renderAgreeStatus = (memberName, memberagree, memberagreetime) => {
    if (!btnAgreeTerms || !memberAgreeResult) return;

    const agreed = String(memberagree || "").trim() === "Yes";
    const text = formatAgreeText(memberName, memberagreetime);

    if (agreed && text) {
      btnAgreeTerms.disabled = true;
      btnAgreeTerms.classList.add("is-hidden");
      memberAgreeResult.textContent = text;
      memberAgreeResult.classList.remove("is-hidden");
      return;
    }

    btnAgreeTerms.disabled = false;
    btnAgreeTerms.classList.remove("is-hidden");
    btnAgreeTerms.textContent = "我已同意會員條款";
    memberAgreeResult.textContent = "";
    memberAgreeResult.classList.add("is-hidden");
  };

  const openModal = (modal) => {
    if (!modal) return;
    modal.classList.remove("is-hidden");
    modal.setAttribute("aria-hidden", "false");
  };

  const closeModal = (modal) => {
    if (!modal) return;
    modal.classList.add("is-hidden");
    modal.setAttribute("aria-hidden", "true");

    if (document.activeElement && modal.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  };

  const setPwdToggleState = (btn, input) => {
    if (!btn || !input) return;
    const willShow = input.type === "password";
    input.type = willShow ? "text" : "password";
    btn.setAttribute("aria-pressed", willShow ? "true" : "false");
  };

  const resetMemberPwdModal = () => {
    if (memberPwdTitle) memberPwdTitle.textContent = "請輸入密碼";
    if (memberPwdDesc) memberPwdDesc.textContent = "請輸入密碼後繼續操作";

    if (memberPwdCurrentGroup) memberPwdCurrentGroup.classList.remove("is-hidden");
    if (memberPwdNewGroup) memberPwdNewGroup.classList.add("is-hidden");

    if (memberPwdCurrent) {
      memberPwdCurrent.value = "";
      memberPwdCurrent.type = "password";
    }

    if (memberPwdNew) {
      memberPwdNew.value = "";
      memberPwdNew.type = "password";
    }

    if (btnToggleMemberPwdCurrent) btnToggleMemberPwdCurrent.setAttribute("aria-pressed", "false");
    if (btnToggleMemberPwdNew) btnToggleMemberPwdNew.setAttribute("aria-pressed", "false");
  };

  const resolveMemberPwd = (payload) => {
    if (!memberPwdResolver) {
      closeModal(memberPwdModal);
      return;
    }

    const fn = memberPwdResolver;
    memberPwdResolver = null;
    closeModal(memberPwdModal);
    fn(payload);
  };

  const openMemberPwdModal = ({
    title = "請輸入密碼",
    subtitle = "請輸入密碼後繼續操作",
    mode = "single"
  } = {}) => {
    resetMemberPwdModal();

    if (memberPwdTitle) memberPwdTitle.textContent = title;
    if (memberPwdDesc) memberPwdDesc.textContent = subtitle;

    const isDouble = mode === "double";
    if (memberPwdNewGroup) memberPwdNewGroup.classList.toggle("is-hidden", !isDouble);

    openModal(memberPwdModal);

    setTimeout(() => {
      memberPwdCurrent?.focus();
    }, 0);

    return new Promise((resolve) => {
      memberPwdResolver = resolve;
    });
  };

  const requestSinglePassword = async ({ title, subtitle }) => {
    const result = await openMemberPwdModal({
      title,
      subtitle,
      mode: "single"
    });

    if (!result) return null;

    const pwd = String(result.oldPassword || "");
    if (!isASCII_8_20(pwd)) {
      alert("原密碼須輸入 8~20 半形字元，且不可輸入全形");
      return null;
    }

    return pwd;
  };

  const requestDoublePassword = async ({ title, subtitle }) => {
    const result = await openMemberPwdModal({
      title,
      subtitle,
      mode: "double"
    });

    if (!result) return null;

    const oldPwd = String(result.oldPassword || "");
    const newPwd = String(result.newPassword || "");

    if (!isASCII_8_20(oldPwd)) {
      alert("原密碼須輸入 8~20 半形字元，且不可輸入全形");
      return null;
    }

    if (!isASCII_8_20(newPwd)) {
      alert("新密碼須輸入 8~20 半形字元，且不可輸入全形");
      return null;
    }

    if (oldPwd === newPwd) {
      alert("輸入的新密碼不能與原密碼相同");
      return null;
    }

    return { oldPwd, newPwd };
  };

  const loadMember = async () => {
    const r = await api({ action: "get", memberID });
    if (!r.ok) {
      alert(r.message || "無法讀取會員資料，請聯繫阿偌亞客運客服中心");
      window.location.href = `${getLevelPrefix()}aurorabus.html`;
      return;
    }

    const m = r.member || {};
    const name = String(m.membername || "");
    const birthday = formatDateToInput(m.memberbirthday || "");
    const sex = normalizeSex(m.membersex || "男");
    const membergmail = m.membergmail == null ? "" : String(m.membergmail);
    const memberagree = String(m.memberagree || "No");
    const memberagreetime = String(m.memberagreetime || "");

    currentMemberAgree = memberagree;

    if (elName) elName.value = name;
    if (elBirthday) elBirthday.value = birthday;
    if (elSex) elSex.value = sex;
    if (elMembergmail) elMembergmail.value = membergmail;

    setTitle(name);
    renderAgreeStatus(name, memberagree, memberagreetime);

    original = { name, birthday, sex, membergmail, memberagree, memberagreetime };
    window.MemberPageState.externalChanged = false;
    setEditing(false);
  };

  const saveAll = async () => {
    if (!isEditing) return false;

    const changedForm = formChanged();
    const changedExternal = window.MemberPageState.externalChanged === true;

    if (!changedForm && !changedExternal) {
      alert("會員資料目前尚未有變更的帳號資訊");
      setEditing(false);
      return false;
    }

    if (!changedForm && changedExternal) {
      alert("會員資料已成功儲存");
      await loadMember();
      return true;
    }

    const cur = readCurrentForm();

    if (!NAME_ALLOWED.test(cur.name)) {
      alert("會員名稱須輸入4~20半形字元，且不可輸入特殊符號或全形");
      return false;
    }

    const nameLen = unitLenHalfWidthRule(cur.name);
    if (nameLen < 4 || nameLen > 20) {
      alert("會員名稱須輸入4~20半形字元，且不可輸入特殊符號或全形");
      return false;
    }

    const birthday = normalizeBirthdayDash(cur.birthday);
    if (!birthday.ok) {
      alert("目前輸入的出生年月日格式錯誤，須為YYYY-MM-DD");
      return false;
    }

    if (birthday.value && elBirthday) elBirthday.value = birthday.value;
    cur.birthday = birthday.value;

    if (cur.membergmail.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cur.membergmail)) {
      alert("目前輸入的Gmail 格式不正確");
      return false;
    }

    if (cur.membergmail.trim() !== "") {
      const lower = cur.membergmail.trim().toLowerCase();
      const okDomain =
        lower.endsWith("@gmail.com") ||
        lower.endsWith("@yahoo.com") ||
        lower.endsWith("@yahoo.com.tw");

      if (!okDomain) {
        alert("Gmail 僅接受 gmail 及 yahoo 信箱");
        return false;
      }
    }

    if (cur.membergmail !== original.membergmail) {
      const pwd = await requestSinglePassword({
        title: "變更 Gmail",
        subtitle: "變更 Gmail須輸入原密碼後方可繼續"
      });

      if (pwd === null) {
        alert("無法變更 Gmail，請再試一次");
        return false;
      }

      const rgmail = await api({
        action: "update_gmail",
        memberID,
        password: pwd,
        membergmail: cur.membergmail === "" ? null : cur.membergmail,
      });

      if (!rgmail.ok) {
        alert(rgmail.message || "無法變更 Gmail，請再試一次");
        return false;
      }

      alert("Gmail 已成功變更");
      window.MemberPageState.externalChanged = true;
    }

    if (cur.name !== original.name || cur.birthday !== original.birthday || cur.sex !== original.sex) {
      const rProfile = await api({
        action: "update_profile",
        memberID,
        membername: cur.name,
        memberbirthday: toDbDate(cur.birthday),
        membersex: cur.sex,
      });

      if (!rProfile.ok) {
        alert(rProfile.message || "無法儲存會員資料，請再試一次");
        return false;
      }
    }

    setTitle(cur.name);
    syncStateName(cur.name);
    syncProfileState({
      membergmail: cur.membergmail,
      birthday: cur.birthday,
      sex: cur.sex
    });

    alert("會員資料已成功儲存");
    await loadMember();
    return true;
  };

  const changePassword = async () => {
    const pwdPair = await requestDoublePassword({
      title: "變更密碼",
      subtitle: "請輸入原密碼與新密碼"
    });

    if (!pwdPair) {
      alert("無法變更密碼，請再試一次");
      return;
    }

    const { oldPwd, newPwd } = pwdPair;

    const r = await api({
      action: "change_password",
      memberID,
      oldPassword: oldPwd,
      newPassword: newPwd,
    });

    if (!r.ok) {
      alert(r.message || "無法變更密碼，請再試一次");
      return;
    }

    alert("密碼已成功變更");
    window.MemberPageState.externalChanged = true;
  };

  const askPassword = async (title) => {
    return await requestSinglePassword({
      title,
      subtitle: `${title}需要輸入原密碼後方可繼續`
    });
  };

  const disableAccount = async () => {
    const pwd = await askPassword("停用帳號");
    if (!pwd) {
      alert("停用帳號失敗，請再試一次");
      return;
    }

    const ok = confirm("帳號即將停用，是否停用帳號？");
    if (!ok) return;

    const r = await api({ action: "disable_account", memberID, password: pwd });
    if (!r.ok) {
      alert(r.message || "無法停用帳號，請再試一次");
      return;
    }

    alert("帳戶已成功停用");
    AuroraBusState.resetState();
    window.location.href = `${getLevelPrefix()}aurorabus.html`;
  };

  const deleteAccount = async () => {
    const pwd = await askPassword("刪除帳號");
    if (!pwd) {
      alert("無法刪除帳號，請再試一次");
      return;
    }

    const ok = confirm("帳號即將刪除，此動作不可復原，是否刪除帳號？");
    if (!ok) return;

    const r = await api({ action: "delete_account", memberID, password: pwd });
    if (!r.ok) {
      alert(r.message || "無法刪除帳號，請再試一次");
      return;
    }

    alert("帳戶已成功刪除");
    AuroraBusState.resetState();
    window.location.href = `${getLevelPrefix()}aurorabus.html`;
  };

  const performLogout = () => {
    AuroraBusState.resetState();
    alert("帳戶已成功登出");
    window.location.href = `${getLevelPrefix()}aurorabus.html`;
  };

  const handleLogoutWhileEditing = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    tryLeave(() => performLogout());
  };

  const bindModalCloseByBackdrop = () => {
    document.addEventListener("click", (e) => {
      const closeType = e.target?.getAttribute?.("data-close");
      if (closeType === "memberPwd") {
        resolveMemberPwd(null);
      }
    });
  };

  document.addEventListener("DOMContentLoaded", async () => {
    if (memberTermsFrame) {
      memberTermsFrame.src = "memberterms.pdf";
    }

    bindModalCloseByBackdrop();
    await loadMember();

    btnEdit?.addEventListener("click", () => {
      if (String(currentMemberAgree).trim() !== "Yes") {
        alert("須先同意會員條款，方可編輯會員資料");
        return;
      }
      setEditing(true);
    });

    btnSave?.addEventListener("click", saveAll);
    btnChangePwd?.addEventListener("click", changePassword);
    btnDisableAccount?.addEventListener("click", disableAccount);
    btnDeleteAccount?.addEventListener("click", deleteAccount);

    btnAgreeTerms?.addEventListener("click", async () => {
      const r = await api({ action: "agree_terms", memberID });

      if (!r.ok) {
        alert(r.message || "會員條款同意失敗");
        return;
      }

      const m = r.member || {};
      const agreedName = String(m.membername || "");
      const agreedFlag = String(m.memberagree || "No");
      const agreedTime = String(m.memberagreetime || "");

      currentMemberAgree = agreedFlag;
      syncAgreeState(agreedFlag, agreedTime);
      renderAgreeStatus(agreedName, agreedFlag, agreedTime);

      original.memberagree = agreedFlag;
      original.memberagreetime = agreedTime;
    });

    btnToggleMemberPwdCurrent?.addEventListener("click", () => {
      setPwdToggleState(btnToggleMemberPwdCurrent, memberPwdCurrent);
    });

    btnToggleMemberPwdNew?.addEventListener("click", () => {
      setPwdToggleState(btnToggleMemberPwdNew, memberPwdNew);
    });

    btnConfirmMemberPwdModal?.addEventListener("click", () => {
      resolveMemberPwd({
        oldPassword: String(memberPwdCurrent?.value || ""),
        newPassword: String(memberPwdNew?.value || "")
      });
    });

    btnCancelMemberPwdModal?.addEventListener("click", () => resolveMemberPwd(null));
    btnCloseMemberPwdModal?.addEventListener("click", () => resolveMemberPwd(null));

    if (memberPwdCurrent) {
      memberPwdCurrent.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (memberPwdNewGroup && !memberPwdNewGroup.classList.contains("is-hidden")) {
            memberPwdNew?.focus();
          } else {
            btnConfirmMemberPwdModal?.click();
          }
        }
      });
    }

    if (memberPwdNew) {
      memberPwdNew.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          btnConfirmMemberPwdModal?.click();
        }
      });
    }

    if (btnLogout) {
      btnLogout.addEventListener("click", handleLogoutWhileEditing, true);
    }

    const gobackBtn = $("gobackBtn");
    gobackBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      tryLeave(() => history.back());
    }, true);

    document.addEventListener("click", (e) => {
      if (!hasPendingEditSession()) return;

      const target = e.target.closest("a, button");
      if (!target) return;

      if (target.closest("#memberPwdModal")) return;
      if (target.closest("#avatarPreviewModal")) return;
      if (target.closest("#avatarEditModal")) return;

      if (target.id === "btnlogout") return;
      if (target.id === "gobackBtn") return;
      if (target.id === "btnSave") return;
      if (target.id === "btnEdit") return;
      if (target.id === "btnChangePwd") return;
      if (target.id === "btnChangeAvatar") return;
      if (target.id === "btnDisableAccount") return;
      if (target.id === "btnDeleteAccount") return;
      if (target.id === "btnAgreeTerms") return;
      if (target.id === "btnAvatarPreview") return;
      if (target.id === "btnCloseAvatarPreview") return;
      if (target.id === "btnCloseAvatarEdit") return;
      if (target.id === "btnAvatarApply") return;
      if (target.id === "btnConfirmMemberPwdModal") return;
      if (target.id === "btnCancelMemberPwdModal") return;
      if (target.id === "btnCloseMemberPwdModal") return;
      if (target.id === "btnToggleMemberPwdCurrent") return;
      if (target.id === "btnToggleMemberPwdNew") return;

      let href = "";

      if (target.tagName === "A") {
        href = String(target.getAttribute("href") || "").trim();
        if (!href || href === "#" || href.startsWith("javascript:")) return;
      } else if (target.tagName === "BUTTON") {
        href = String(target.getAttribute("data-href") || "").trim();
        if (!href) return;
      }

      e.preventDefault();
      e.stopImmediatePropagation();
      e.stopPropagation();

      tryLeave(() => {
        window.location.href = href;
      });
    }, true);

    window.addEventListener("beforeunload", (e) => {
      if (!hasPendingEditSession()) return;
      e.preventDefault();
      e.returnValue = "";
    });
  });
})();