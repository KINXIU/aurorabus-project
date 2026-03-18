/* ==========================================================================
   member.js（重修：編輯/儲存按鈕行為固定版）
   ✅ 規則（照你要求鎖死）：
   1) 按【編輯資訊】→ 編輯自己 disabled；儲存解除 disabled；欄位+中間四按鍵解鎖
   2) 按【儲存資訊】→
      - 若都沒變（含外部變更旗標）→ alert「會員資料目前尚未有變更的帳號資訊」
      - 有變更才送出，成功才 alert「會員資料已成功儲存」
   3) 儲存成功後 → 自動退出編輯：中間四按鍵回 disabled + 欄位 disabled + 儲存 disabled + 編輯恢復可按
   ========================================================================== */

(() => {
  "use strict";

  const $ = (id) => document.getElementById(id); // 依 id 取得 DOM

  // ✅ 給其他檔案（例如 memberphotodisplay.js）共用：外部變更旗標
  // 例如：大頭貼變更成功、密碼變更成功...等（但尚未按最後儲存）
  window.MemberPageState = window.MemberPageState || {
    externalChanged: false,
  };

  const isASCII_8_20 = (s) => /^[!-~]{8,20}$/.test(String(s || "")); // 密碼半形 8~20 驗證
  const normalizeSex = (s) => (s === "女" ? "女" : "男"); // 性別只允許男/女

  const unitLenHalfWidthRule = (s) => { // 半形=1、全形/中文=2（沿用註冊邏輯）
    const str = String(s || ""); // 轉字串避免 null
    let n = 0; // 累計長度
    for (let i = 0; i < str.length; i++) { // 逐字判斷
      const code = str.charCodeAt(i); // 取得字碼
      n += (code <= 0x7f) ? 1 : 2; // 半形加 1，其餘加 2
    }
    return n; // 回傳加權長度
  };

  const isValidDate = (y, m, d) => { // 驗證日期是否合法
    const dt = new Date(y, m - 1, d); // 建立日期物件
    return dt.getFullYear() === y && (dt.getMonth() + 1) === m && dt.getDate() === d; // 回推比對
  };

  const NAME_ALLOWED = /^[一-鿿A-Za-z0-9 ]+$/; // 名稱允許字元（不含特殊符號）

  const normalizeBirthdayDash = (raw) => { // 生日正規化 YYYY-MM-DD
    const s = String(raw || "").trim(); // 取得並清除前後空白
    if (!s) return { ok: true, value: "" }; // 空值允許

    const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/); // 僅接受 YYYY-MM-DD
    if (!m) return { ok: false, value: "" }; // 格式不符

    const y = Number(m[1]); // 年
    const mo = Number(m[2]); // 月
    const d = Number(m[3]); // 日

    if (!isValidDate(y, mo, d)) return { ok: false, value: "" }; // 日期不合法

    return {
      ok: true,
      value: `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` // 補零後回傳
    };
  };

  const formatDateToInput = (dbDate) => { // 資料庫日期轉成輸入框格式
    if (!dbDate) return ""; // 無值回空字串
    return String(dbDate).trim(); // 會員頁統一顯示 YYYY-MM-DD
  };

  const toDbDate = (inputDate) => { // 輸入框日期轉回資料庫格式
    const s = String(inputDate || "").trim(); // 取值
    if (s === "") return ""; // 空值回空
    return s; // 已經是 YYYY-MM-DD，直接回傳
  };

  const getLevelPrefix = () => { // 依頁面層級取得相對路徑前綴
    const lv = document.body?.getAttribute("data-level"); // 讀 data-level
    if (lv === "2") return "../"; // 二層頁
    if (lv === "1") return "./"; // 一層頁
    return "../"; // fallback
  };

  const gotoLogin = () => { // 導向登入頁
    const pre = getLevelPrefix(); // 取得前綴
    window.location.href = `${pre}login/login.html`; // 跳登入頁
  };

  const api = async (payload) => { // 共用 API 呼叫
    const res = await fetch("member.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null); // 嘗試解析 JSON
    if (!data) return { ok: false, message: "後端回傳格式錯誤，請聯繫阿偌亞客運客服中心 (03)495-9758" }; // 後端非 JSON
    return data; // 回傳後端資料
  };

  // ------------------------------------------------------------------------
  // auth
  // ------------------------------------------------------------------------
  const st = AuroraBusState.getState(); // 取得全域狀態
  const auth = st?.auth || {}; // 讀 auth
  const memberID = String(auth.ID || auth.memberID || "").trim(); // 會員 ID

  if (!(auth?.isLogin === true && auth?.type === "member" && memberID)) {
    alert("需登入會員帳號方可進入此頁面");
    gotoLogin();
    return;
  }

  // ------------------------------------------------------------------------
  // DOM
  // ------------------------------------------------------------------------
  const elTitleName = $("memberTitleName"); // 粉紅標題名稱
  const elName = $("memberName"); // 名稱欄位
  const elBirthday = $("memberBirthday"); // 生日欄位
  const elSex = $("memberSex"); // 性別欄位
  const elEmail = $("memberEmail"); // email 欄位

  const btnSave = $("btnSave"); // 儲存按鈕
  const btnEdit = $("btnEdit"); // 編輯按鈕

  const btnChangePwd = $("btnChangePwd"); // 變更密碼按鈕
  const btnChangeAvatar = $("btnChangeAvatar"); // 變更頭貼按鈕
  const btnDisableAccount = $("btnDisableAccount"); // 停用帳戶按鈕
  const btnDeleteAccount = $("btnDeleteAccount"); // 刪除帳戶按鈕

  const btnLogout = document.getElementById("btnlogout"); // menu 登出按鈕

  // ------------------------------------------------------------------------
  // state
  // ------------------------------------------------------------------------
  let isEditing = false; // 目前是否為編輯模式
  let original = { name: "", birthday: "", sex: "男", email: "" }; // 最後一次成功儲存/載入的正式值
  let pendingLeaveAction = null; // 暫存使用者原本要執行的跳頁/登出行為

  const setTitle = (name) => { // 更新上方粉紅名稱
    if (!elTitleName) return; // 無 DOM 直接略過
    const v = String(name || "").trim(); // 取值並 trim
    elTitleName.textContent = v === "" ? "user" : v; // 空值顯示 user
  };

  const syncStateName = (newName) => { // 同步更新 AuroraBusState 名稱
    const s = AuroraBusState.getState(); // 取最新 state
    if (!s?.auth) return; // 無 auth 不處理
    s.auth.name = newName; // 同步 name
    s.auth.membername = newName; // 同步 membername
    AuroraBusState.setState(s); // 寫回 state
  };

  const readCurrentForm = () => ({ // 讀取目前表單值
    name: String(elName?.value || "").trim(),
    birthday: String(elBirthday?.value || "").trim(),
    sex: normalizeSex(elSex?.value),
    email: String(elEmail?.value || "").trim(),
  });

  const formChanged = () => { // 比對表單與正式值是否不同
    const cur = readCurrentForm(); // 讀目前表單
    return (
      cur.name !== original.name ||
      cur.birthday !== original.birthday ||
      cur.sex !== original.sex ||
      cur.email !== original.email
    );
  };

  const hasAnyChange = () => { // 只要表單或外部變更旗標有變就算未儲存
    return formChanged() || window.MemberPageState.externalChanged === true;
  };

  const revertForm = () => { // 放棄未儲存變更，回到最後正式值
    if (elName) elName.value = original.name; // 還原名稱
    if (elBirthday) elBirthday.value = original.birthday; // 還原生日
    if (elSex) elSex.value = original.sex; // 還原性別
    if (elEmail) elEmail.value = original.email; // 還原 email
    setTitle(original.name); // 粉紅名稱回到正式值
    window.MemberPageState.externalChanged = false; // 清除外部變更旗標
    setEditing(false); // 離開編輯模式
  };

  const confirmLeaveWithoutSave = () => { // 統一未儲存離頁提示
    if (!isEditing || !hasAnyChange()) return true; // 無變更直接放行
    return confirm("當前會員資料尚未儲存變更\n按【確定】即跳離此頁面，不變更任何資料\n按【取消】繼續變更會員資料"); // 有變更才詢問
  };

  const continuePendingAction = () => { // 執行使用者原本點選的動作
    if (!pendingLeaveAction) return; // 沒有待執行動作就結束
    const action = pendingLeaveAction; // 先取出
    pendingLeaveAction = null; // 立刻清空避免重複觸發
    action(); // 執行原本操作
  };

  const tryLeave = (leaveAction) => { // 所有離頁/登出/返回都走這個入口
    if (!isEditing || !hasAnyChange()) { // 沒有未儲存變更
      leaveAction(); // 直接執行原本操作
      return;
    }

    pendingLeaveAction = leaveAction; // 暫存原本要做的動作

    if (confirmLeaveWithoutSave()) { // 使用者選擇確定放棄變更
      revertForm(); // 先取消未儲存變更
      continuePendingAction(); // 再繼續原本點擊的操作
      return;
    }

    pendingLeaveAction = null; // 使用者按取消則丟棄暫存動作
  };

  // ------------------------------------------------------------------------
  // ✅ 編輯狀態切換（照你指定）
  // ------------------------------------------------------------------------
  const setEditing = (on) => {
    isEditing = !!on;

    // 欄位：編輯中解鎖，否則鎖回
    if (elName) elName.disabled = !isEditing;
    if (elBirthday) elBirthday.disabled = !isEditing;
    if (elSex) elSex.disabled = !isEditing;
    if (elEmail) elEmail.disabled = !isEditing;

    // 中間四按鍵：編輯中解鎖，否則鎖回
    const lock = !isEditing;
    if (btnChangePwd) btnChangePwd.disabled = lock;
    if (btnChangeAvatar) btnChangeAvatar.disabled = lock;
    if (btnDisableAccount) btnDisableAccount.disabled = lock;
    if (btnDeleteAccount) btnDeleteAccount.disabled = lock;

    // 底部兩鍵（你的規則）
    if (btnEdit) btnEdit.disabled = isEditing;   // 編輯按下去自己 dis
    if (btnSave) btnSave.disabled = !isEditing;  // 進編輯 → 儲存解除 dis；離開編輯 → 儲存 dis
  };

  // ------------------------------------------------------------------------
  // load
  // ------------------------------------------------------------------------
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

    if (elName) elName.value = name;
    if (elBirthday) elBirthday.value = birthday;
    if (elSex) elSex.value = sex;
    if (elEmail) elEmail.value = email;

    setTitle(name);

    original = { name, birthday, sex, email };

    // ✅ 讀取後不算變更
    window.MemberPageState.externalChanged = false;

    // ✅ 一律回到非編輯狀態
    setEditing(false);
  };

  // ------------------------------------------------------------------------
  // save（你要的儲存條件）
  // ------------------------------------------------------------------------
  const saveAll = async () => {
    // 你說「按儲存才判斷有沒有變」→ 不要在按鈕 disabled 上做限制
    if (!isEditing) {
      // 正常不會發生（因為非編輯時 btnSave 會 disabled），保底
      return false;
    }

    if (!hasAnyChange()) {
      alert("會員資料目前尚未有變更的帳號資訊");
      return false;
    }

    const cur = readCurrentForm();

    if (!NAME_ALLOWED.test(cur.name)) { // 名稱字元檢查
      alert("會員名稱須輸入4~20半形字元，且不可輸入特殊符號或全形");
      return false;
    }

    const nameLen = unitLenHalfWidthRule(cur.name); // 名稱加權長度
    if (nameLen < 4 || nameLen > 20) {
      alert("會員名稱須輸入4~20半形字元，且不可輸入特殊符號或全形");
      return false;
    }

    const birthday = normalizeBirthdayDash(cur.birthday); // 生日格式檢查
    if (!birthday.ok) {
      alert("目前輸入的出生年月日格式錯誤，須為YYYY-MM-DD");
      return false;
    }
    if (birthday.value && elBirthday) elBirthday.value = birthday.value; // 回寫正規化生日
    cur.birthday = birthday.value; // 送出也使用正規化值

    // email 格式（允許空）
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

    // 1) email 若改了 → 先變更完成（這是變更，不是最後儲存訊息）
    if (cur.email !== original.email) {
      alert("變更信箱需輸入密碼方可變更郵件信箱");
      const pwd = prompt("請輸入原密碼：", "");
      if (pwd === null) return alert("無法變更信箱，請再試一次"), false;
      if (!isASCII_8_20(pwd)) return alert("原密碼須輸入 8~20 半形字元，且不可輸入全形"), false;

      const rEmail = await api({
        action: "update_email",
        memberID,
        password: pwd,
        memberemail: cur.email === "" ? null : cur.email,
      });

      if (!rEmail.ok) return alert(rEmail.message || "無法變更信箱，請再試一次"), false;

      alert("信箱已成功變更");
      // ✅ 這類也算變更（但最後已儲存，仍要按你指定的儲存訊息）
      window.MemberPageState.externalChanged = true;
    }

    // 2) profile（name/birthday/sex）若有變更才打
    if (cur.name !== original.name || cur.birthday !== original.birthday || cur.sex !== original.sex) {
      const rProfile = await api({
        action: "update_profile",
        memberID,
        membername: cur.name,
        memberbirthday: toDbDate(cur.birthday),
        membersex: cur.sex,
      });

      if (!rProfile.ok) return alert(rProfile.message || "無法儲存會員資料，請再試一次"), false;
    }

    // ✅ 同步粉紅標題 + state（你要可改名且同步）
    setTitle(cur.name);
    syncStateName(cur.name);

    // ✅ 最後才顯示「已成功儲存」
    alert("會員資料已成功儲存");

    // ✅ 儲存完成後：清旗標、回非編輯、四按鍵回 dis（由 loadMember/setEditing(false) 完成）
    await loadMember();
    return true;
  };

  // ------------------------------------------------------------------------
  // 其它動作（不動原邏輯，只補：成功後標記外部變更）
  // ------------------------------------------------------------------------
  const changePassword = async () => {
    alert("變更密碼須輸入原密碼及新密碼方可變更密碼");

    const oldPwd = prompt("請輸入原密碼：", "");
    if (oldPwd === null) return alert("無法變更密碼，請再試一次");

    const newPwd = prompt("請輸入新密碼：", "");
    if (newPwd === null) return alert("無法變更密碼，請再試一次");

    if (!isASCII_8_20(oldPwd)) return alert("原密碼須輸入 8~20 半形字元，且不可輸入全形");
    if (!isASCII_8_20(newPwd)) return alert("新密碼須輸入 8~20 半形字元，且不可輸入全形");
    if (oldPwd === newPwd) return alert("輸入的新密碼不能與原密碼相同");

    const r = await api({
      action: "change_password",
      memberID,
      oldPassword: oldPwd,
      newPassword: newPwd,
    });

    if (!r.ok) return alert(r.message || "無法變更密碼，請再試一次");

    alert("密碼已成功變更");
    window.MemberPageState.externalChanged = true; // ✅ 變更完成但未最後儲存
  };

  const askPassword = (title) => {
    alert(`${title}需要輸入密碼方可${title}`);
    const pwd = prompt("請輸入原密碼：", "");
    if (pwd === null) return null;
    if (!isASCII_8_20(pwd)) return alert("原密碼須輸入 8~20 半形字元，且不可輸入全形"), null;
    return pwd;
  };

  const disableAccount = async () => {
    const pwd = askPassword("停用帳號");
    if (!pwd) return alert("停用帳號失敗，請再試一次");

    const ok = confirm("帳號即將停用，是否停用帳號？");
    if (!ok) return;

    const r = await api({ action: "disable_account", memberID, password: pwd });
    if (!r.ok) return alert(r.message || "無法停用帳號，請再試一次");

    alert("帳戶已成功停用");
    AuroraBusState.resetState();
    window.location.href = `${getLevelPrefix()}aurorabus.html`;
  };

  const deleteAccount = async () => {
    const pwd = askPassword("刪除帳號");
    if (!pwd) return alert("無法刪除帳號，請再試一次");

    const ok = confirm("帳號即將刪除，此動作不可復原，是否刪除帳號？");
    if (!ok) return;

    const r = await api({ action: "delete_account", memberID, password: pwd });
    if (!r.ok) return alert(r.message || "無法刪除帳號，請再試一次");

    alert("帳戶已成功刪除");
    AuroraBusState.resetState();
    window.location.href = `${getLevelPrefix()}aurorabus.html`;
  };

  const performLogout = () => { // 實際執行登出
    AuroraBusState.resetState(); // 清除登入狀態
    alert("帳戶已成功登出"); // 顯示登出訊息
    window.location.href = `${getLevelPrefix()}aurorabus.html`; // 回首頁
  };

  const handleLogoutWhileEditing = (e) => { // menu 登出也走統一離頁流程
    e.preventDefault(); // 先攔截原本連結
    e.stopImmediatePropagation(); // 阻止其他 click handler 先執行
    tryLeave(() => performLogout()); // 有未儲存先提示，確定後再登出
  };

  // ------------------------------------------------------------------------
  // init
  // ------------------------------------------------------------------------
  document.addEventListener("DOMContentLoaded", async () => {
    await loadMember();

    btnEdit?.addEventListener("click", () => setEditing(true)); // 進入編輯模式
    btnSave?.addEventListener("click", saveAll); // 儲存資料

    btnChangePwd?.addEventListener("click", changePassword); // 變更密碼
    btnDisableAccount?.addEventListener("click", disableAccount); // 停用帳號
    btnDeleteAccount?.addEventListener("click", deleteAccount); // 刪除帳號

    if (btnLogout) btnLogout.addEventListener("click", handleLogoutWhileEditing, true); // 攔截 menu 登出

    const gobackBtn = $("gobackBtn"); // 取得返回按鈕
    gobackBtn?.addEventListener("click", (e) => { // 攔截返回
      e.preventDefault(); // 先攔截原本返回
      e.stopImmediatePropagation(); // 阻止其他事件先跑
      tryLeave(() => history.back()); // 確定放棄變更後才返回
    }, true);

    document.querySelectorAll("#sideMenu a").forEach((link) => { // 攔截側邊選單所有連結
      link.addEventListener("click", (e) => {
        const href = link.getAttribute("href"); // 讀 href
        if (!href || link.id === "btnlogout") return; // 無 href 或已由登出專用處理者接管就略過
        e.preventDefault(); // 先攔截預設跳頁
        e.stopImmediatePropagation(); // 阻止其他 click handler
        tryLeave(() => { window.location.href = href; }); // 確定後才前往原本目的地
      }, true);
    });

    window.addEventListener("beforeunload", (e) => { // 攔截重新整理/關閉分頁
      if (!isEditing || !hasAnyChange()) return; // 沒有未儲存變更就不擋
      e.preventDefault(); // 啟用瀏覽器原生提示
    });
  });
})();