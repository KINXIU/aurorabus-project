"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);

  const els = {
    keyword: $("keywordInput"),
    listSummary: $("listSummary"),
    list: $("mainstaList"),
    btnCreate: $("btnCreate"),
    formTitle: $("formTitle"),
    form: $("mainstaForm"),
    mainstaID: $("mainstaID"),
    mainstaname: $("mainstaname"),
    mainstaaddress: $("mainstaaddress"),
    mainstatel: $("mainstatel"),
    iframeurl: $("iframeurl"),
    btnSave: $("btnSave"),
    btnReload: $("btnReload"),
    btnCancel: $("btnCancel"),
    btnDelete: $("btnDelete"),
    message: $("APTSmainstaMessage"),
  };
  els.editor = document.querySelector(".APTSmainsta-editor");

  const ID_PATTERN = /^(NTP|TP|YL|KL|TY|HZ|ML|TZ|CH|NT|HL|CY|TN|KH|TT|KM|LJ|PH)[0-9]+$/;
  const GOOGLE_MAPS_EMBED_PREFIX = "https://www.google.com/maps/embed";

  const emptyRecord = () => ({
    id: 0,
    mainstaID: "",
    mainstaname: "",
    mainstaaddress: "",
    mainstatel: "",
    iframeurl: "",
  });

  const state = {
    items: [],
    mode: "idle",
    selectedId: 0,
    original: emptyRecord(),
    suppressBeforeUnload: false,
  };

  const apiJson = async (payload) => {
    try {
      const res = await fetch("APTSmainsta.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);
      if (!data) return { ok: false, message: `後端回傳格式錯誤 HTTP ${res.status}` };
      return data;
    } catch (err) {
      return { ok: false, message: `連線失敗：${err.message}` };
    }
  };

  const setMessage = (msg, isError = false) => {
    els.message.textContent = msg || "";
    els.message.classList.toggle("is-error", !!isError);
  };

  const formData = () => ({
    id: Number(state.selectedId || 0),
    mainstaID: els.mainstaID.value.trim().toUpperCase(),
    mainstaname: els.mainstaname.value.trim(),
    mainstaaddress: els.mainstaaddress.value.trim(),
    mainstatel: els.mainstatel.value.trim(),
    iframeurl: els.iframeurl.value.trim(),
  });

  const snapshot = (record) => JSON.stringify({
    id: Number(record.id || 0),
    mainstaID: String(record.mainstaID || "").trim().toUpperCase(),
    mainstaname: String(record.mainstaname || "").trim(),
    mainstaaddress: String(record.mainstaaddress || "").trim(),
    mainstatel: String(record.mainstatel || "").trim(),
    iframeurl: String(record.iframeurl || "").trim(),
  });

  const hasPendingChanges = () => {
    if (state.mode === "idle") return false;
    return snapshot(formData()) !== snapshot(state.original);
  };

  const isDuplicateMainstaID = (mainstaID, currentId = 0) => state.items.some((item) => (
    String(item.mainstaID || "").trim().toUpperCase() === mainstaID &&
    Number(item.id) !== Number(currentId)
  ));

  const validateRecord = (record) => {
    if (!record.mainstaID || !record.mainstaname || !record.mainstaaddress || !record.mainstatel || !record.iframeurl) {
      return "所有欄位皆為必填";
    }

    if (!ID_PATTERN.test(record.mainstaID)) {
      return "mainstaID 格式錯誤，請使用縣市英文縮寫加流水號，例如 HZ01、NTP01、TY06";
    }

    if (isDuplicateMainstaID(record.mainstaID, record.id)) {
      return "mainstaID 已存在，不可重複";
    }

    try {
      const url = new URL(record.iframeurl);
      if (
        !url.href.includes(GOOGLE_MAPS_EMBED_PREFIX) ||
        url.protocol !== "https:" ||
        url.hostname !== "www.google.com" ||
        !url.pathname.startsWith("/maps/embed")
      ) {
        return "iframe URL 不符格式規定，請輸入 Google Maps embed 連結";
      }
    } catch (_err) {
      return "iframe URL 不符格式規定，請輸入 Google Maps embed 連結";
    }

    return "";
  };

  const isLocalValidationMessage = (msg) => [
    "所有欄位皆為必填",
    "mainstaID 格式錯誤，請使用縣市英文縮寫加流水號，例如 HZ01、NTP01、TY06",
    "mainstaID 已存在，不可重複",
    "iframe URL 不符格式規定，請輸入 Google Maps embed 連結",
  ].includes(msg);

  const setForm = (record) => {
    els.mainstaID.value = record.mainstaID || "";
    els.mainstaname.value = record.mainstaname || "";
    els.mainstaaddress.value = record.mainstaaddress || "";
    els.mainstatel.value = record.mainstatel || "";
    els.iframeurl.value = record.iframeurl || "";
  };

  const setFormDisabled = () => {
    const disabled = state.mode === "idle";
    for (const input of [els.mainstaID, els.mainstaname, els.mainstaaddress, els.mainstatel, els.iframeurl]) {
      input.disabled = disabled;
    }
  };

  const setEditorModeUI = () => {
    const idle = state.mode === "idle";
    els.editor?.classList.toggle("is-idle", idle);
    els.form.classList.toggle("is-hidden", idle);
  };

  const setButtons = () => {
    const active = state.mode !== "idle";
    const changed = hasPendingChanges();
    const validation = active ? validateRecord(formData()) : "";

    if (validation && changed) {
      setMessage(validation, true);
    } else if (!validation && isLocalValidationMessage(els.message.textContent)) {
      setMessage("");
    }

    els.btnSave.disabled = !active || !changed || !!validation;
    els.btnReload.disabled = state.mode !== "edit";
    els.btnCancel.disabled = !active || !changed;
    els.btnDelete.disabled = state.mode !== "edit";
    setFormDisabled();
    setEditorModeUI();
  };

  const filteredItems = () => {
    const keyword = els.keyword.value.trim().toLowerCase();
    return state.items
      .filter((item) => {
        if (!keyword) return true;
        const haystack = `${item.mainstaID || ""} ${item.mainstaname || ""}`.toLowerCase();
        return haystack.includes(keyword);
      })
      .sort((a, b) => String(a.mainstaID).localeCompare(String(b.mainstaID), "zh-Hant"));
  };

  const renderList = () => {
    const items = filteredItems();
    els.listSummary.textContent = `顯示 ${items.length} / ${state.items.length} 筆場站`;

    if (!items.length) {
      els.list.innerHTML = `<div class="APTSmainsta-empty">查無符合條件的場站</div>`;
      return;
    }

    els.list.innerHTML = items.map((item) => {
      const active = state.mode === "edit" && Number(item.id) === Number(state.selectedId);
      return `
        <button class="APTSmainsta-card js-mainsta-card${active ? " is-active" : ""}" type="button" data-id="${item.id}">
          <span class="APTSmainsta-card-main">
            <span class="APTSmainsta-card-id">${escapeHtml(item.mainstaID)}</span>
            <span class="APTSmainsta-card-name">${escapeHtml(item.mainstaname)}</span>
          </span>
          <span class="APTSmainsta-card-address">${escapeHtml(item.mainstaaddress)}</span>
        </button>
      `;
    }).join("");
  };

  const ensureCanLeaveCurrent = (message) => {
    if (!hasPendingChanges()) return true;
    return confirm(message);
  };

  const enterIdle = () => {
    state.mode = "idle";
    state.selectedId = 0;
    state.original = emptyRecord();
    setForm(emptyRecord());
    els.formTitle.textContent = "請選擇或新增場站";
    renderList();
    setButtons();
    setMessage("");
  };

  const enterCreate = () => {
    if (!ensureCanLeaveCurrent("目前資料尚未儲存，新增場站後變更將不會保留。確定要新增？")) return;
    state.mode = "create";
    state.selectedId = 0;
    state.original = emptyRecord();
    setForm(emptyRecord());
    els.formTitle.textContent = "新增場站";
    renderList();
    setButtons();
    setMessage("新增模式：請輸入所有必填欄位");
    els.mainstaID.focus();
  };

  const enterEdit = async (id, message = "資料已載入", skipConfirm = false) => {
    if (!skipConfirm && !ensureCanLeaveCurrent("目前資料尚未儲存，切換資料後變更將不會保留。確定要切換？")) {
      renderList();
      return;
    }

    setMessage("資料載入中...");
    const r = await apiJson({ action: "get", id });
    if (!r.ok) {
      setMessage(r.message || "資料載入失敗", true);
      return;
    }

    state.mode = "edit";
    state.selectedId = Number(r.item.id || id);
    state.original = { ...emptyRecord(), ...r.item };
    setForm(state.original);
    els.formTitle.textContent = `編輯場站 ${state.original.mainstaID}`;
    upsertItem(state.original);
    renderList();
    setButtons();
    setMessage(message);
  };

  const reloadList = async () => {
    const r = await apiJson({ action: "list" });
    if (!r.ok) {
      setMessage(r.message || "場站資料載入失敗", true);
      return false;
    }

    state.items = Array.isArray(r.items) ? r.items : [];
    renderList();
    return true;
  };

  const upsertItem = (item) => {
    const index = state.items.findIndex((row) => Number(row.id) === Number(item.id));
    if (index >= 0) {
      state.items[index] = item;
    } else {
      state.items.push(item);
    }
  };

  const saveData = async () => {
    const record = formData();
    const validation = validateRecord(record);

    if (validation) {
      setMessage(validation, true);
      setButtons();
      return;
    }

    if (!hasPendingChanges()) {
      setMessage("資料未變動，不需要儲存", true);
      return;
    }

    els.btnSave.disabled = true;
    setMessage("儲存中...");

    const r = await apiJson({
      action: state.mode === "create" ? "create" : "update",
      item: record,
      originalId: state.selectedId,
    });

    if (!r.ok) {
      setMessage(r.message || "儲存失敗", true);
      setButtons();
      return;
    }

    await reloadList();
    if (r.item?.id) {
      state.mode = "edit";
      state.selectedId = Number(r.item.id);
      state.original = { ...emptyRecord(), ...r.item };
      setForm(state.original);
      els.formTitle.textContent = `編輯場站 ${state.original.mainstaID}`;
    }
    renderList();
    setButtons();
    setMessage(r.message || "儲存成功");
    alert(r.message || "儲存成功");
  };

  const reloadData = () => {
    if (state.mode !== "edit" || !state.selectedId) return;
    if (!ensureCanLeaveCurrent("目前資料尚未儲存，重新載入後變更將不會保留。確定要重新載入？")) return;
    state.suppressBeforeUnload = true;
    window.location.reload();
  };

  const cancelData = () => {
    if (state.mode === "idle") return;

    if (state.mode === "create") {
      if (!ensureCanLeaveCurrent("確定取消新增？已輸入內容將不會保留。")) return;
      enterIdle("已取消新增");
      return;
    }

    if (!hasPendingChanges()) {
      setMessage("沒有需要還原的變更");
      return;
    }

    if (!confirm("確定要取消目前變更？尚未儲存的內容將不會保留。")) return;
    setForm(state.original);
    setButtons();
    setMessage("已還原到載入時資料");
  };

  const deleteData = async () => {
    if (state.mode !== "edit" || !state.selectedId) return;
    if (!confirm("確定要刪除此場站？")) return;
    if (!confirm("再次確認：刪除後將無法復原，確定刪除？")) return;

    setMessage("刪除中...");
    const r = await apiJson({ action: "delete", id: state.selectedId });
    if (!r.ok) {
      setMessage(r.message || "刪除失敗", true);
      setButtons();
      return;
    }

    await reloadList();
    enterIdle(r.message || "刪除成功");
    alert(r.message || "刪除成功");
  };

  els.keyword.addEventListener("input", renderList);
  els.btnCreate.addEventListener("click", enterCreate);
  els.list.addEventListener("click", (e) => {
    const card = e.target.closest(".js-mainsta-card");
    if (!card) return;
    enterEdit(Number(card.dataset.id || 0));
  });

  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    saveData();
  });

  for (const input of [els.mainstaID, els.mainstaname, els.mainstaaddress, els.mainstatel, els.iframeurl]) {
    input.addEventListener("input", () => {
      if (input === els.mainstaID) {
        const cursor = input.selectionStart;
        input.value = input.value.toUpperCase();
        input.setSelectionRange(cursor, cursor);
      }
      setButtons();
    });
  }

  els.btnReload.addEventListener("click", reloadData);
  els.btnCancel.addEventListener("click", cancelData);
  els.btnDelete.addEventListener("click", deleteData);

  window.addEventListener("beforeunload", (e) => {
    if (state.suppressBeforeUnload || !hasPendingChanges()) return;
    e.preventDefault();
    e.returnValue = "";
  });

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  reloadList().then((ok) => {
    if (ok) enterIdle();
  });
});