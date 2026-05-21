/* ========================================================================== 
[A 模組資訊]
檔案名稱：APTSlostfind.js
用途：失物招領調整後臺管理頁
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);

  const els = {
    dateSelect: $("lostfindDateSelect"),
    lostfindSelect: $("lostfindIdSelect"),
    editor: $("APTSlostfindEditor"),
    message: $("APTSlostfindMessage"),

    lostfindIdField: $("lostfindIdField"),
    lostfindDateField: $("lostfindDateField"),

    lostfindID: $("lostfindID"),
    lostfinddate: $("lostfinddate"),
    finditems: $("finditems"),
    itemsstyle: $("itemsstyle"),
    mainstaID: $("mainstaID"),

    btnCreate: $("btnCreateLostfind"),
    btnDelete: $("btnDeleteLostfind"),
    btnSave: $("btnSaveLostfind"),
    btnReload: $("btnReloadLostfind"),
    btnCancel: $("btnCancelLostfind")
  };

  let globalDataMap = {}; // { 'YYYY-MM-DD': ['ID1', 'ID2'] }
  let currentMode = "idle"; // 'idle' | 'create' | 'edit'
  let originalMainData = null;

  const INITIAL_MESSAGE = "請選擇拾獲日期或失物編號，或按新增失物資料";

  const todayDash = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const apiJson = async (payload) => {
    const method = payload.action && payload.action.startsWith("get_") ? "GET" : "POST";
    const init = {
      method: method,
      headers: { "Content-Type": "application/json" }
    };
    
    let url = "APTSlostfind.php";
    if (method === "GET") {
      const q = new URLSearchParams(payload).toString();
      url += "?" + q;
    } else {
      init.body = JSON.stringify(payload);
    }

    try {
      const res = await fetch(url, init);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      return JSON.parse(text);
    } catch (err) {
      return { ok: false, message: `無法連線至伺服器：${err.message}` };
    }
  };

  function setMessage(msg, isError = false) {
    if (!els.message) return;
    els.message.textContent = msg;
    if (isError) {
      els.message.classList.add("is-error");
    } else {
      els.message.classList.remove("is-error");
    }
  }

  function setSelectorsDisabled(disabled) {
    if (els.dateSelect) els.dateSelect.disabled = !!disabled;
    if (els.lostfindSelect) els.lostfindSelect.disabled = !!disabled;
  }

  function setCreateLayout() {
    els.lostfindIdField?.classList.add("is-hidden");
    els.lostfindDateField?.classList.add("APTSlostfind-field--wide");
  }

  function setEditLayout() {
    els.lostfindIdField?.classList.remove("is-hidden");
    els.lostfindDateField?.classList.remove("APTSlostfind-field--wide");
  }

  function confirmPendingChanges(message) {
    if (!hasChanged()) return true;
    return confirm(message);
  }

  function rebuildDateSelect() {
    if (!els.dateSelect) return;
    const currentVal = els.dateSelect.value;
    els.dateSelect.innerHTML = `<option value="">請選擇日期</option>`;
    
    const dates = Object.keys(globalDataMap).sort((a, b) => b.localeCompare(a));
    dates.forEach(d => {
      const opt = document.createElement("option");
      opt.value = d;
      opt.textContent = d;
      els.dateSelect.appendChild(opt);
    });
    
    if (dates.includes(currentVal)) {
      els.dateSelect.value = currentVal;
    }
  }

  function rebuildIdSelect(dateKey) {
    if (!els.lostfindSelect) return;
    const currentVal = els.lostfindSelect.value;
    els.lostfindSelect.innerHTML = `<option value="">請選擇失物編號</option>`;
    
    let ids = [];
    if (dateKey) {
      ids = globalDataMap[dateKey] || [];
    } else {
      // 兩個選單都能直接選擇，不鎖定：如果沒選日期，列出所有 ID
      Object.values(globalDataMap).forEach(arr => {
        ids = ids.concat(arr);
      });
      // 降序排列 (新的在前)
      ids.sort((a, b) => b.localeCompare(a));
    }
    
    ids.forEach(id => {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = id;
      els.lostfindSelect.appendChild(opt);
    });
    
    if (ids.includes(currentVal)) {
      els.lostfindSelect.value = currentVal;
    }
  }

  async function loadOptions(silent = false) {
    if (!silent) setMessage("資料載入中…");
    const r = await apiJson({ action: "list_options" });
    if (!r.ok) {
      setMessage(r.message || "載入失敗", true);
      return;
    }

    globalDataMap = r.data || {};
    
    // 載入場站選項
    if (els.mainstaID && r.stations) {
      els.mainstaID.innerHTML = `<option value="">請選擇場站</option>`;
      r.stations.forEach(sta => {
        els.mainstaID.insertAdjacentHTML("beforeend", `<option value="${sta.mainstaID}">${sta.mainstaname} (${sta.mainstaID})</option>`);
      });
    }

    rebuildDateSelect();
    rebuildIdSelect("");

    if (!silent) {
      const hasData = Object.keys(globalDataMap).length > 0;
      setMessage(hasData ? INITIAL_MESSAGE : "目前無資料，可按新增", !hasData);
    }
    
    refreshActionButtons();
  }

  function clearEditor() {
    currentMode = "idle";
    originalMainData = null;
    els.editor?.classList.add("is-hidden"); // 選好才能顯示出來米色面板
    setEditLayout();
    setSelectorsDisabled(false);
    
    if (els.lostfindID) els.lostfindID.value = "";
    if (els.lostfinddate) els.lostfinddate.value = "";
    if (els.finditems) els.finditems.value = "";
    if (els.itemsstyle) els.itemsstyle.value = "";
    if (els.mainstaID) els.mainstaID.value = "";
  }

  function resetSelectors() {
    if (els.dateSelect) els.dateSelect.value = "";
    if (els.lostfindSelect) els.lostfindSelect.value = "";
    rebuildIdSelect("");
  }

  function setCreateMode() {
    currentMode = "create";
    resetSelectors();
    setCreateLayout();
    setSelectorsDisabled(true);
    
    if (els.lostfindID) els.lostfindID.value = "";
    
    if (els.lostfinddate) els.lostfinddate.value = todayDash(); // 新增模式下，拾獲日期可以直接填滿
    if (els.finditems) els.finditems.value = "";
    if (els.itemsstyle) els.itemsstyle.value = "";
    if (els.mainstaID) els.mainstaID.value = "";

    els.editor?.classList.remove("is-hidden");
    setMessage("");
    refreshActionButtons();
  }

  async function loadDetail(id) {
    if (!id) return;
    clearEditor();
    currentMode = "edit";
    setEditLayout();
    setSelectorsDisabled(false);
    setMessage("載入資料中…");
    
    const r = await apiJson({ action: "get_detail", lostfindID: id });
    if (!r.ok) {
      setMessage(r.message || "讀取資料失敗", true);
      currentMode = "idle";
      return;
    }
    
    const d = r.data || {};
    originalMainData = { ...d };

    if (els.lostfindID) els.lostfindID.value = d.lostfindID || "";
    if (els.lostfinddate) els.lostfinddate.value = d.lostfinddate || "";
    if (els.finditems) els.finditems.value = d.finditems || "";
    if (els.itemsstyle) els.itemsstyle.value = d.itemsstyle || "";
    if (els.mainstaID) els.mainstaID.value = d.mainstaID || "";

    els.editor?.classList.remove("is-hidden"); // 成功載入後顯示米色面板
    setMessage("");
    refreshActionButtons();
  }

  function hasChanged() {
    if (currentMode === "idle") return false;
    if (currentMode === "create") {
      return (
        (els.lostfinddate?.value || "") !== todayDash() ||
        (els.finditems?.value || "").trim() !== "" ||
        (els.itemsstyle?.value || "").trim() !== "" ||
        (els.mainstaID?.value || "") !== ""
      );
    }
    if (currentMode === "edit" && originalMainData) {
      return (
        (els.lostfinddate?.value || "") !== (originalMainData.lostfinddate || "") ||
        (els.finditems?.value || "") !== (originalMainData.finditems || "") ||
        (els.itemsstyle?.value || "") !== (originalMainData.itemsstyle || "") ||
        (els.mainstaID?.value || "") !== (originalMainData.mainstaID || "")
      );
    }
    return false;
  }

  function createRequiredReady() {
    return Boolean(
      (els.lostfinddate?.value || "").trim() &&
      (els.finditems?.value || "").trim() &&
      (els.mainstaID?.value || "").trim()
    );
  }

  function refreshActionButtons() {
    const changed = hasChanged();

    if (currentMode === "create") {
      if (els.btnDelete) els.btnDelete.disabled = true;
      if (els.btnSave) els.btnSave.disabled = !createRequiredReady();
      if (els.btnReload) els.btnReload.disabled = false;
      if (els.btnCancel) els.btnCancel.disabled = false;
      return;
    }

    if (currentMode === "edit") {
      if (els.btnDelete) els.btnDelete.disabled = false;
      if (els.btnSave) els.btnSave.disabled = !changed;
      if (els.btnReload) els.btnReload.disabled = false;
      if (els.btnCancel) els.btnCancel.disabled = !changed;
      return;
    }

    if (els.btnDelete) els.btnDelete.disabled = true;
    if (els.btnSave) els.btnSave.disabled = true;
    if (els.btnReload) els.btnReload.disabled = true;
    if (els.btnCancel) els.btnCancel.disabled = true;
  }

  async function saveLostfind() {
    const dateVal = (els.lostfinddate?.value || "").trim();
    const findVal = (els.finditems?.value || "").trim();
    const staVal = (els.mainstaID?.value || "").trim();

    if (!dateVal) return alert("請輸入拾獲日期");
    if (!findVal) return alert("請輸入拾獲物品");
    if (!staVal) return alert("請選擇拾獲場站");

    if (!confirm("確定要儲存失物資料？")) return;
    
    setMessage("儲存中…");
    const payload = {
      action: currentMode === "create" ? "create_lostfind" : "update_main",
      lostfinddate: dateVal,
      finditems: findVal,
      itemsstyle: els.itemsstyle?.value || "",
      mainstaID: staVal
    };
    if (currentMode === "edit") {
      payload.lostfindID = els.lostfindID?.value || "";
    }

    const r = await apiJson(payload);
    if (!r.ok) {
      setMessage(r.message || "儲存失敗", true);
      return;
    }

    setMessage(r.message || "儲存成功");
    
    const savedID = r.lostfindID || payload.lostfindID;
    await loadOptions(true); // reload options silently
    
    if (savedID) {
      const matchDate = Object.keys(globalDataMap).find(d => globalDataMap[d].includes(savedID));
      if (matchDate) {
        if (els.dateSelect) els.dateSelect.value = matchDate;
        rebuildIdSelect(matchDate);
        if (els.lostfindSelect) els.lostfindSelect.value = savedID;
      }
      await loadDetail(savedID);
    }
  }

  async function deleteLostfind() {
    const id = els.lostfindID?.value;
    if (!id) return;
    if (!confirm(`確定要刪除失物資料 [${id}]？此操作無法復原。`)) return;

    setMessage("刪除中…");
    const r = await apiJson({ action: "delete_lostfind", lostfindID: id });
    if (!r.ok) {
      setMessage(r.message || "刪除失敗", true);
      return;
    }
    
    clearEditor();
    resetSelectors();
    await loadOptions(true);
    setMessage(`已成功刪除 [${id}] 資料`);
    refreshActionButtons();
  }

  function handleReload() {
    // 重新載入，按了要重新刷新頁面
    if (!confirmPendingChanges("目前失物資料尚未完成，重新載入後尚未儲存的變更將不會保留。確定要重新載入？")) return;
    location.reload();
  }

  function cancelChanges() {
    if (!confirmPendingChanges("確定要取消目前失物資料操作？尚未儲存的變更將不會保留。")) return;
    clearEditor();
    resetSelectors();
    setMessage(INITIAL_MESSAGE);
    refreshActionButtons();
  }

  // --- Events ---
  els.dateSelect?.addEventListener("change", () => {
    const val = els.dateSelect.value;
    if (!val) {
      // 若清空日期，不鎖定 ID，顯示所有 ID
      rebuildIdSelect("");
      clearEditor();
      setMessage(INITIAL_MESSAGE);
      refreshActionButtons();
      return;
    }
    rebuildIdSelect(val);
    clearEditor();
    setMessage("請選擇失物編號");
    refreshActionButtons();
  });

  els.lostfindSelect?.addEventListener("change", () => {
    const id = els.lostfindSelect.value;
    if (!id) {
      clearEditor();
      setMessage(els.dateSelect.value ? "請選擇失物編號" : INITIAL_MESSAGE);
      refreshActionButtons();
      return;
    }
    
    // 反向同步日期
    if (els.dateSelect) {
      const dateKey = Object.keys(globalDataMap).find(d => globalDataMap[d].includes(id));
      if (dateKey) {
        els.dateSelect.value = dateKey;
        // 如果原本是顯示所有 ID，這時選擇了某個 ID，是否要縮限？
        // 為了避免使用者選了 ID 後，ID 選單突然縮短，我們可以直接更新日期選單就好，
        // 或者同步把 ID 選單重建為該日期的選項
        rebuildIdSelect(dateKey);
        els.lostfindSelect.value = id;
      }
    }
    loadDetail(id);
  });

  els.btnCreate?.addEventListener("click", () => {
    if (!confirmPendingChanges("目前失物資料尚未完成，確定要放棄並新增資料？")) return;
    setCreateMode();
  });
  
  els.btnDelete?.addEventListener("click", deleteLostfind);
  els.btnSave?.addEventListener("click", saveLostfind);
  els.btnReload?.addEventListener("click", handleReload);
  els.btnCancel?.addEventListener("click", cancelChanges);

  for (const input of [els.lostfinddate, els.finditems, els.itemsstyle, els.mainstaID]) {
    input?.addEventListener("input", refreshActionButtons);
    input?.addEventListener("change", refreshActionButtons);
  }

  window.addEventListener("beforeunload", (e) => {
    if (!hasChanged()) return;
    e.preventDefault();
    e.returnValue = "";
  });

  loadOptions();
});