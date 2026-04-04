/* ==========================================================================
   member.js
   規則：
   1) 未同意會員條款前，不可按【編輯資訊】
   2) 按【我已同意條款】後：
      - 後端寫入 memberagree = Yes / memberagreetime = 當下時間
      - 按鈕隱藏
      - 僅顯示「會員XXX已於YYYY/MM/DD HH:mm同意會員條款」
   3) 按【編輯資訊】→ 進入編輯模式
      - 編輯自己 disabled
      - 儲存解除 disabled
      - 欄位 + 中間四按鍵解鎖
   4) 只要進入編輯模式，在尚未按儲存前：
      - 不管資料有沒有變動
      - 關閉網頁 / 登出 / 返回 / 點 menu / 點任何連結跳頁
      - 都要先跳出未儲存確認視窗
   5) 按【儲存資訊】：
      - 若都沒變 → alert「會員資料目前尚未有變更的帳號資訊」後回到已儲存狀態
      - 有變更才送出，成功才 alert「會員資料已成功儲存」
   6) 儲存成功後 → 自動退出編輯：
      - 中間四按鍵回 disabled
      - 欄位 disabled
      - 儲存 disabled
      - 編輯恢復可按
   ========================================================================== */

(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  window.MemberPageState = window.MemberPageState || {
    externalChanged: false,
  };

  const isASCII_8_20 = (s) => /^[!-~]{8,20}$/.test(String(s || ""));
  const normalizeSex = (s) => (s === "女" ? "女" : "男");

  const unitLenHalfWidthRule = (s) => {
    const str = String(s || "");
    let n = 0;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      n += (code <= 0x7f) ? 1 : 2;
    }
    return n;
  };

  const isValidDate = (y, m, d) => {
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && (dt.getMonth() + 1) === m && dt.getDate() === d;
  };

  const NAME_ALLOWED = /^[一-鿿A-Za-z0-9 ]+$/;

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
    if (s === "") return "";
    return s;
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
      return { ok: false, message: "後端回傳格式錯誤，請聯繫阿偌亞客運客服中心 (03)495-9758" };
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
  const elEmail = $("memberEmail");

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

  const memberAvatar = $("memberAvatar");
  const avatarPreviewImg = $("avatarPreviewImg");
  const avatarCropImg = $("avatarCropImg");
  const btnAvatarPreview = $("btnAvatarPreview");
  const btnCloseAvatarPreview = $("btnCloseAvatarPreview");
  const btnCloseAvatarEdit = $("btnCloseAvatarEdit");
  const btnAvatarApply = $("btnAvatarApply");
  const avatarFileInput = $("avatarFileInput");
  const avatarPreviewModal = $("avatarPreviewModal");
  const avatarEditModal = $("avatarEditModal");

  let isEditing = false;
  let currentMemberAgree = "No";
  let original = {
    name: "",
    birthday: "",
    sex: "男",
    email: "",
    memberagree: "No",
    memberagreetime: ""
  };
  let pendingLeaveAction = null;

  let selectedAvatarBase64 = "";
  let croppedAvatarBase64 = "";
  let currentAvatarUrl = "";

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
    email: String(elEmail?.value || "").trim(),
  });

  const formChanged = () => {
    const cur = readCurrentForm();
    return (
      cur.name !== original.name ||
      cur.birthday !== original.birthday ||
      cur.sex !== original.sex ||
      cur.email !== original.email
    );
  };

  const hasPendingEditSession = () => isEditing === true;

  const setEditing = (on) => {
    isEditing = !!on;

    if (elName) elName.disabled = !isEditing;
    if (elBirthday) elBirthday.disabled = !isEditing;
    if (elSex) elSex.disabled = !isEditing;
    if (elEmail) elEmail.disabled = !isEditing;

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
    if (elEmail) elEmail.value = original.email;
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

  const getAvatarBasePath = () => `${getLevelPrefix()}輔助檔案/account/member/`;

  const buildAvatarUrl = (filename) => `${getAvatarBasePath()}${filename}`;

  const applyAvatarToAll = (src) => {
    currentAvatarUrl = src;

    if (memberAvatar) memberAvatar.src = src;
    if (avatarPreviewImg) avatarPreviewImg.src = src;
    if (avatarCropImg) avatarCropImg.src = src;
  };

  const loadAvatarByMemberID = () => {
    const base = getAvatarBasePath();
    const realSrc = `${base}${memberID}.png?t=${Date.now()}`;
    const nullSrc = `${base}null.png?t=${Date.now()}`;

    const img = new Image();
    img.onload = () => applyAvatarToAll(realSrc);
    img.onerror = () => applyAvatarToAll(nullSrc);
    img.src = realSrc;
  };

  const setCropPreview = (src) => {
    if (avatarCropImg) avatarCropImg.src = src;
  };

  const readFileAsDataURL = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("圖片讀取失敗"));
    reader.readAsDataURL(file);
  });

  const openModal = (modal) => {
    if (!modal) return;
    modal.classList.remove("is-hidden");
    modal.setAttribute("aria-hidden", "false");
  };

  const closeModal = (modal) => {
    if (!modal) return;
    modal.classList.add("is-hidden");
    modal.setAttribute("aria-hidden", "true");
  };

  const bindModalCloseByBackdrop = () => {
    document.addEventListener("click", (e) => {
      const closeType = e.target?.getAttribute?.("data-close");
      if (closeType === "avatarPreview") closeModal(avatarPreviewModal);
      if (closeType === "avatarEdit") closeModal(avatarEditModal);
    });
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
    const email = m.memberemail == null ? "" : String(m.memberemail);
    const memberagree = String(m.memberagree || "No");
    const memberagreetime = String(m.memberagreetime || "");

    currentMemberAgree = memberagree;

    if (elName) elName.value = name;
    if (elBirthday) elBirthday.value = birthday;
    if (elSex) elSex.value = sex;
    if (elEmail) elEmail.value = email;

    setTitle(name);
    renderAgreeStatus(name, memberagree, memberagreetime);

    original = { name, birthday, sex, email, memberagree, memberagreetime };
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

    if (cur.email.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cur.email)) {
      alert("目前輸入的信箱格式不正確");
      return false;
    }

    if (cur.email.trim() !== "") {
      const lower = cur.email.trim().toLowerCase();
      const okDomain =
        lower.endsWith("@gmail.com") ||
        lower.endsWith("@yahoo.com") ||
        lower.endsWith("@yahoo.com.tw");

      if (!okDomain) {
        alert("信箱僅接受 gmail 及 yahoo 信箱");
        return false;
      }
    }

    if (cur.email !== original.email) {
      alert("變更信箱須輸入密碼方可變更郵件信箱\n按【確定】即繼續變更信箱");
      const pwd = prompt("請輸入原密碼：", "");
      if (pwd === null) {
        alert("無法變更信箱，請再試一次");
        return false;
      }
      if (!isASCII_8_20(pwd)) {
        alert("原密碼須輸入 8~20 半形字元，且不可輸入全形");
        return false;
      }

      const rEmail = await api({
        action: "update_email",
        memberID,
        password: pwd,
        memberemail: cur.email === "" ? null : cur.email,
      });

      if (!rEmail.ok) {
        alert(rEmail.message || "無法變更信箱，請再試一次");
        return false;
      }

      alert("信箱已成功變更");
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

    alert("會員資料已成功儲存");
    await loadMember();
    return true;
  };

  const changePassword = async () => {
    alert("變更密碼須輸入原密碼及新密碼方可變更密碼");

    const oldPwd = prompt("請輸入原密碼：", "");
    if (oldPwd === null) {
      alert("無法變更密碼，請再試一次");
      return;
    }

    const newPwd = prompt("請輸入新密碼：", "");
    if (newPwd === null) {
      alert("無法變更密碼，請再試一次");
      return;
    }

    if (!isASCII_8_20(oldPwd)) {
      alert("原密碼須輸入 8~20 半形字元，且不可輸入全形");
      return;
    }

    if (!isASCII_8_20(newPwd)) {
      alert("新密碼須輸入 8~20 半形字元，且不可輸入全形");
      return;
    }

    if (oldPwd === newPwd) {
      alert("輸入的新密碼不能與原密碼相同");
      return;
    }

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

  const askPassword = (title) => {
    alert(`${title}需要輸入密碼方可${title}\n按【確定】即繼續${title}`);
    const pwd = prompt("請輸入原密碼：", "");
    if (pwd === null) return null;
    if (!isASCII_8_20(pwd)) {
      alert("原密碼須輸入 8~20 半形字元，且不可輸入全形");
      return null;
    }
    return pwd;
  };

  const disableAccount = async () => {
    const pwd = askPassword("停用帳號");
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
    const pwd = askPassword("刪除帳號");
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

  const openAvatarPreview = () => {
    if (!currentAvatarUrl) loadAvatarByMemberID();
    openModal(avatarPreviewModal);
  };

  const openAvatarEdit = () => {
    selectedAvatarBase64 = "";
    croppedAvatarBase64 = "";
    if (currentAvatarUrl) {
      setCropPreview(currentAvatarUrl);
    } else {
      loadAvatarByMemberID();
    }
    openModal(avatarEditModal);
  };

  const handleAvatarFileChange = async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;

    const isPng = file.type === "image/png" || /\.png$/i.test(file.name || "");
    if (!isPng) {
      alert("目前僅接受 PNG 圖片");
      e.target.value = "";
      return;
    }

    try {
      const base64 = await readFileAsDataURL(file);
      selectedAvatarBase64 = base64;
      croppedAvatarBase64 = base64;
      setCropPreview(base64);
    } catch {
      alert("圖片讀取失敗，請重新選擇");
    } finally {
      e.target.value = "";
    }
  };

  const applyAvatar = async () => {
    if (!croppedAvatarBase64) {
      alert("請先選擇圖片");
      return;
    }

    const r = await api({
      action: "upload_avatar",
      memberID,
      croppedBase64: croppedAvatarBase64,
      fullBase64: selectedAvatarBase64 || croppedAvatarBase64
    });

    if (!r.ok) {
      alert(r.message || "大頭貼更新失敗");
      return;
    }

    const newUrl = String(r.avatarUrl || "").trim();
    if (newUrl) {
      const finalUrl = `${newUrl}${newUrl.includes("?") ? "&" : "?"}t=${Date.now()}`;
      applyAvatarToAll(finalUrl);
    } else {
      loadAvatarByMemberID();
    }

    window.MemberPageState.externalChanged = true;
    closeModal(avatarEditModal);
    alert("大頭貼已成功變更");
  };

  document.addEventListener("DOMContentLoaded", async () => {
    if (memberTermsFrame) {
      memberTermsFrame.src = "memberterms.pdf";
    }

    bindModalCloseByBackdrop();
    await loadMember();
    loadAvatarByMemberID();

    btnEdit?.addEventListener("click", () => {
      if (String(currentMemberAgree).trim() !== "Yes") {
        alert("須先同意會員條款，方可編輯會員資料");
        return;
      }
      setEditing(true);
    });

    btnSave?.addEventListener("click", saveAll);

    btnChangePwd?.addEventListener("click", changePassword);
    btnChangeAvatar?.addEventListener("click", openAvatarEdit);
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

    btnAvatarPreview?.addEventListener("click", openAvatarPreview);
    btnCloseAvatarPreview?.addEventListener("click", () => closeModal(avatarPreviewModal));
    btnCloseAvatarEdit?.addEventListener("click", () => closeModal(avatarEditModal));
    avatarFileInput?.addEventListener("change", handleAvatarFileChange);
    btnAvatarApply?.addEventListener("click", applyAvatar);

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