"use strict";

/* ==========================================================================
   APTSABN.js
   AuroraBus 後台第四層：客運須知調整
   ========================================================================== */

document.addEventListener("DOMContentLoaded", () => {
  const CONFIG = {
    apiUrl: "APTSABN.php",
    types: ["運輸契約", "性騷擾防制"],
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    tbody: $("noticeTbody"),
    form: $("noticeForm"),
    editTitle: $("editTitle"),
    statusText: $("statusText"),
    type: $("noticeType"),
    date: $("noticeDate"),
    name: $("noticeName"),
    sortOrder: $("noticeSortOrder"),
    currentPdfState: $("currentPdfState"),
    currentWordState: $("currentWordState"),
    btnOpenPdf: $("btnOpenPdf"),
    pdfInput: $("pdfInput"),
    wordInput: $("wordInput"),
    pdfSelectedName: $("pdfSelectedName"),
    wordSelectedName: $("wordSelectedName"),
    btnClearPdf: $("btnClearPdf"),
    btnClearWord: $("btnClearWord"),
    btnNew: $("btnNew"),
    btnDeleteAll: $("btnDeleteAll"),
    btnSave: $("btnSave"),
    btnReload: $("btnReload"),
    btnCancel: $("btnCancel"),
    message: $("noticeMessage"),
  };

  const state = {
    items: [],
    selectedItem: null,
    mode: "none",
    isDirty: false,
    isSaving: false,
    selectedPdfFile: null,
    selectedWordFile: null,
    nameTouchedByUser: false,
    isProgrammaticNameChange: false,
  };

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const trimValue = (value) => String(value ?? "").trim();
  const hasPdfExtension = (file) => /\.pdf$/i.test(String(file?.name || ""));
  const hasDocxExtension = (file) => /\.docx$/i.test(String(file?.name || ""));

  const normalizePdfName = (name) => {
    let value = trimValue(name)
      .replace(/[\0\/\\:*?"<>|]/g, "")
      .replace(/\s+/gu, " ")
      .trim();

    let oldValue = "";
    while (oldValue !== value) {
      oldValue = value;
      value = value.replace(/\.pdf$/iu, "").replace(/\.docx$/iu, "").trim();
    }

    return value ? `${value}.pdf` : "";
  };

  const setNoticeNameValue = (value, touched = false) => {
    if (!els.name) return;

    state.isProgrammaticNameChange = true;
    els.name.value = value;
    state.isProgrammaticNameChange = false;
    state.nameTouchedByUser = touched;
  };

  const isUploadPairSelected = () => Boolean(state.selectedPdfFile && state.selectedWordFile);
  const isPartialUpload = () => Boolean(state.selectedPdfFile) !== Boolean(state.selectedWordFile);

  const getToday = () => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  };

  const setMessage = (message = "", type = "") => {
    if (!els.message) return;

    els.message.textContent = message;
    els.message.classList.toggle("is-error", type === "error");
    els.message.classList.toggle("is-success", type === "success");
  };

  const setFileName = (target, file) => {
    if (!target) return;

    if (file) {
      target.textContent = file.name;
      target.classList.add("has-file");
      return;
    }

    target.textContent = "尚未選擇檔案";
    target.classList.remove("has-file");
  };

  const getItemsByType = (type, excludeId = null) => state.items.filter((item) => {
    const sameType = String(item.type || "") === String(type || "");
    const notExcluded = excludeId === null || String(item.id) !== String(excludeId);
    return sameType && notExcluded;
  });

  const getSortMaxForCurrentEditor = () => {
    const type = trimValue(els.type?.value);

    if (!CONFIG.types.includes(type) || !["add", "update"].includes(state.mode)) {
      return 1;
    }

    const excludeId = state.mode === "update" ? state.selectedItem?.id ?? null : null;
    return getItemsByType(type, excludeId).length + 1;
  };

  const applySortRule = () => {
    if (!els.sortOrder) return;

    if (!["add", "update"].includes(state.mode)) {
      els.sortOrder.min = "1";
      els.sortOrder.max = "1";
      els.sortOrder.disabled = true;
      els.sortOrder.readOnly = false;
      return;
    }

    const max = Math.max(1, getSortMaxForCurrentEditor());
    const current = Number.parseInt(trimValue(els.sortOrder.value), 10);
    const nextValue = Number.isInteger(current) ? Math.min(Math.max(current, 1), max) : max;

    els.sortOrder.min = "1";
    els.sortOrder.max = String(max);
    els.sortOrder.value = String(nextValue);
    els.sortOrder.disabled = false;
    els.sortOrder.readOnly = max <= 1;
    els.sortOrder.classList.toggle("is-readonly", max <= 1);

    if (max <= 1) {
      els.sortOrder.title = "此類別目前只有 1 筆資料，排序固定為 1";
    } else {
      els.sortOrder.title = `此類別排序可設定 1 到 ${max}，儲存後同類別其他資料會自動順排`;
    }
  };

  const markDirty = () => {
    state.isDirty = true;
    applySortRule();
    updateButtonState();
  };

  const setInputsDisabled = (disabled) => {
    [els.type, els.date, els.name, els.sortOrder, els.pdfInput, els.wordInput].forEach((el) => {
      if (el) el.disabled = disabled;
    });

    if (disabled && els.sortOrder) {
      els.sortOrder.readOnly = false;
      els.sortOrder.classList.remove("is-readonly");
    }
  };

  const resetUploadSelection = () => {
    state.selectedPdfFile = null;
    state.selectedWordFile = null;

    if (els.pdfInput) els.pdfInput.value = "";
    if (els.wordInput) els.wordInput.value = "";

    setFileName(els.pdfSelectedName, null);
    setFileName(els.wordSelectedName, null);
  };

  const setCurrentFileState = (item) => {
    const pdfState = item?.pdfExists ? "PDF 已存在" : "PDF 不存在";
    const wordState = item?.wordExists ? "Word 已存在" : "Word 不存在";

    if (els.currentPdfState) {
      els.currentPdfState.textContent = item ? pdfState : "PDF 尚未選擇資料";
      els.currentPdfState.classList.toggle("is-missing", Boolean(item && !item.pdfExists));
      els.currentPdfState.classList.toggle("is-empty", !item);
    }

    if (els.currentWordState) {
      els.currentWordState.textContent = item ? wordState : "Word 尚未選擇資料";
      els.currentWordState.classList.toggle("is-missing", Boolean(item && !item.wordExists));
      els.currentWordState.classList.toggle("is-empty", !item);
    }

    if (els.btnOpenPdf) {
      els.btnOpenPdf.disabled = !item?.pdfUrl;
    }
  };

  const clearEditor = () => {
    state.selectedItem = null;
    state.mode = "none";
    state.isDirty = false;
    state.isSaving = false;
    state.nameTouchedByUser = false;
    resetUploadSelection();

    if (els.editTitle) els.editTitle.textContent = "文件編輯";
    if (els.type) els.type.value = "";
    if (els.date) els.date.value = "";
    setNoticeNameValue("", false);
    if (els.sortOrder) els.sortOrder.value = "";

    setInputsDisabled(true);
    setCurrentFileState(null);
    setMessage("");
    updateButtonState();
  };

  const loadItemIntoEditor = (item) => {
    state.selectedItem = item;
    state.mode = "update";
    state.isDirty = false;
    state.nameTouchedByUser = false;
    resetUploadSelection();

    if (els.editTitle) els.editTitle.textContent = `文件編輯：${item.type || ""}`;
    if (els.type) els.type.value = item.type || "";
    if (els.date) els.date.value = item.date || item["日期"] || "";
    setNoticeNameValue(item.dataname || "", false);
    if (els.sortOrder) els.sortOrder.value = item.sortOrder ?? "1";

    setInputsDisabled(false);
    applySortRule();
    setCurrentFileState(item);
    setMessage("已載入文件，可修改欄位、排序或重新上傳 PDF / Word", "success");
    updateButtonState();
  };

  const startAdd = () => {
    state.selectedItem = null;
    state.mode = "add";
    state.isDirty = true;
    state.nameTouchedByUser = false;
    resetUploadSelection();

    if (els.editTitle) els.editTitle.textContent = "新增客運須知附件";
    if (els.type) els.type.value = CONFIG.types[0];
    if (els.date) els.date.value = getToday();
    setNoticeNameValue("", false);
    if (els.sortOrder) els.sortOrder.value = String(getItemsByType(CONFIG.types[0]).length + 1);

    setInputsDisabled(false);
    applySortRule();
    setCurrentFileState(null);
    setMessage("新增資料時，項目種類、發佈日期、文件名稱、排序、PDF、Word 缺一不可", "error");
    updateButtonState();
  };

  const markDelete = (item) => {
    state.selectedItem = item;
    state.mode = "delete";
    state.isDirty = true;
    resetUploadSelection();

    if (els.editTitle) els.editTitle.textContent = `標記刪除：${item.type || ""}`;
    if (els.type) els.type.value = item.type || "";
    if (els.date) els.date.value = item.date || item["日期"] || "";
    setNoticeNameValue(item.dataname || "", false);
    if (els.sortOrder) els.sortOrder.value = item.sortOrder ?? "";

    setInputsDisabled(true);
    setCurrentFileState(item);
    setMessage("已標記刪除，按下儲存後才會刪除 SQL 資料與 PDF / Word 檔案", "error");
    updateButtonState();
  };

  const markDeleteAll = () => {
    if (state.items.length === 0) {
      setMessage("目前沒有可刪除的客運須知附件資料", "error");
      return;
    }

    state.selectedItem = null;
    state.mode = "deleteAll";
    state.isDirty = true;
    resetUploadSelection();

    if (els.editTitle) els.editTitle.textContent = "標記全部刪除";
    if (els.type) els.type.value = "";
    if (els.date) els.date.value = "";
    setNoticeNameValue("", false);
    if (els.sortOrder) els.sortOrder.value = "";

    setInputsDisabled(true);
    setCurrentFileState(null);
    setMessage("已標記全部刪除，按下儲存後才會刪除全部 SQL 資料與 PDF / Word 檔案", "error");
    updateButtonState();
  };

  const validateState = () => {
    if (state.mode === "none") {
      return { valid: false, message: "請先新增、編輯或標記刪除資料" };
    }

    if (state.mode === "deleteAll") {
      return {
        valid: state.items.length > 0,
        message: state.items.length > 0 ? "" : "目前沒有資料可刪除",
      };
    }

    if (state.mode === "delete") {
      return {
        valid: Boolean(state.selectedItem?.id),
        message: state.selectedItem?.id ? "" : "找不到要刪除的資料",
      };
    }

    const type = trimValue(els.type?.value);
    const date = trimValue(els.date?.value);
    const name = trimValue(els.name?.value);
    const sortOrder = Number.parseInt(trimValue(els.sortOrder?.value), 10);
    const maxSort = getSortMaxForCurrentEditor();

    if (!type) return { valid: false, message: "請選擇項目種類" };
    if (!CONFIG.types.includes(type)) return { valid: false, message: "項目種類只能選擇運輸契約或性騷擾防制" };
    if (!date) return { valid: false, message: "請輸入發佈日期" };
    if (!name) return { valid: false, message: "請輸入文件名稱" };

    if (!Number.isInteger(sortOrder) || sortOrder < 1 || sortOrder > maxSort) {
      return { valid: false, message: `排序需為 1 到 ${maxSort} 的正整數` };
    }

    if (state.selectedPdfFile && !hasPdfExtension(state.selectedPdfFile)) {
      return { valid: false, message: "PDF 檔案僅接受 .pdf" };
    }

    if (state.selectedWordFile && !hasDocxExtension(state.selectedWordFile)) {
      return { valid: false, message: "Word 檔案僅接受 .docx" };
    }

    if (state.mode === "add" && !isUploadPairSelected()) {
      return { valid: false, message: "新增時 PDF 與 Word 缺一不可" };
    }

    if (isPartialUpload()) {
      return { valid: false, message: "PDF 與 Word 必須成對上傳" };
    }

    if (state.mode === "update") {
      if (!state.selectedItem?.id) {
        return { valid: false, message: "找不到要修改的資料" };
      }

      if ((!state.selectedItem.pdfExists || !state.selectedItem.wordExists) && !isUploadPairSelected()) {
        return { valid: false, message: "目前 PDF 或 Word 缺檔，必須重新上傳完整 PDF 與 Word" };
      }
    }

    return { valid: true, message: "" };
  };

  const updateStatusText = (validation = validateState()) => {
    if (!els.statusText) return;

    els.statusText.classList.toggle("is-dirty", state.isDirty && !["delete", "deleteAll"].includes(state.mode));
    els.statusText.classList.toggle("is-delete", ["delete", "deleteAll"].includes(state.mode));

    if (state.mode === "deleteAll") {
      els.statusText.textContent = "已標記全部刪除";
      return;
    }

    if (state.mode === "delete") {
      els.statusText.textContent = "已標記刪除";
      return;
    }

    if (state.mode === "none") {
      els.statusText.textContent = "尚未選擇";
      return;
    }

    if (!state.isDirty) {
      els.statusText.textContent = state.mode === "add" ? "新增中" : "尚未變更";
      return;
    }

    els.statusText.textContent = validation.valid ? "已變更，尚未儲存" : validation.message;
  };

  const updateButtonState = () => {
    applySortRule();
    const validation = validateState();

    if (els.btnSave) els.btnSave.disabled = state.isSaving || !state.isDirty || !validation.valid;
    if (els.btnCancel) els.btnCancel.disabled = state.isSaving || state.mode === "none";
    if (els.btnReload) els.btnReload.disabled = state.isSaving;
    if (els.btnNew) els.btnNew.disabled = state.isSaving;
    if (els.btnDeleteAll) els.btnDeleteAll.disabled = state.isSaving || state.items.length === 0;
    if (els.btnClearPdf) els.btnClearPdf.disabled = state.isSaving || !state.selectedPdfFile;
    if (els.btnClearWord) els.btnClearWord.disabled = state.isSaving || !state.selectedWordFile;

    updateStatusText(validation);
  };

  const renderTable = () => {
    if (!els.tbody) return;

    if (state.items.length === 0) {
      els.tbody.innerHTML = `<tr><td colspan="7">目前無客運須知附件資料，可按「新增文件」建立</td></tr>`;
      updateButtonState();
      return;
    }

    els.tbody.innerHTML = state.items.map((item) => {
      const pdfClass = item.pdfExists ? "is-ok" : "is-missing";
      const wordClass = item.wordExists ? "is-ok" : "is-missing";

      return `
        <tr>
          <td>${escapeHtml(item.date || item["日期"] || "")}</td>
          <td>${escapeHtml(item.type || "")}</td>
          <td class="APTSABN-table-name">${escapeHtml(item.dataname || "")}</td>
          <td>${escapeHtml(item.sortOrder ?? "")}</td>
          <td class="${pdfClass}">${item.pdfExists ? "已存在" : "不存在"}</td>
          <td class="${wordClass}">${item.wordExists ? "已存在" : "不存在"}</td>
          <td>
            <div class="APTSABN-table-actions">
              <button class="APTSABN-btn APTSABN-btn--sub" type="button" data-action="edit" data-id="${escapeHtml(item.id)}">編輯</button>
              <button class="APTSABN-btn APTSABN-btn--danger" type="button" data-action="delete" data-id="${escapeHtml(item.id)}">刪除</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    els.tbody.querySelectorAll("[data-action='edit']").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = state.items.find((row) => String(row.id) === String(btn.dataset.id));
        if (item) loadItemIntoEditor(item);
      });
    });

    els.tbody.querySelectorAll("[data-action='delete']").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = state.items.find((row) => String(row.id) === String(btn.dataset.id));
        if (item) markDelete(item);
      });
    });

    updateButtonState();
  };

  const loadData = async () => {
    const response = await fetch(`${CONFIG.apiUrl}?action=list&t=${Date.now()}`, {
      cache: "no-store",
    });

    const json = await response.json();

    if (!response.ok || !json.success) {
      throw new Error(json.message || "客運須知資料載入失敗");
    }

    state.items = Array.isArray(json.items) ? json.items : [];
    renderTable();
  };

  const buildSaveFormData = () => {
    const formData = new FormData();
    formData.append("mode", state.mode);

    if (state.selectedItem?.id) {
      formData.append("id", String(state.selectedItem.id));
    }

    if (["add", "update"].includes(state.mode)) {
      formData.append("type", trimValue(els.type?.value));
      formData.append("date", trimValue(els.date?.value));
      formData.append("dataname", trimValue(els.name?.value));
      formData.append("sortOrder", trimValue(els.sortOrder?.value));
    }

    if (state.selectedPdfFile) {
      formData.append("pdfFile", state.selectedPdfFile, state.selectedPdfFile.name);
    }

    if (state.selectedWordFile) {
      formData.append("wordFile", state.selectedWordFile, state.selectedWordFile.name);
    }

    return formData;
  };

  const saveNotice = async () => {
    const validation = validateState();

    if (!validation.valid) {
      setMessage(validation.message, "error");
      updateButtonState();
      return;
    }

    if (state.mode === "deleteAll" && !window.confirm("確定要刪除全部客運須知附件嗎？儲存後將刪除全部資料")) {
      return;
    }

    if (state.mode === "delete" && !window.confirm("確定要刪除此筆客運須知附件嗎？儲存後會刪除資料")) {
      return;
    }

    state.isSaving = true;
    setMessage("儲存中...");
    updateButtonState();

    try {
      const response = await fetch(`${CONFIG.apiUrl}?action=save`, {
        method: "POST",
        body: buildSaveFormData(),
      });

      const json = await response.json();

      if (!response.ok || !json.success) {
        throw new Error(json.message || "儲存失敗");
      }

      setMessage(json.message || "客運須知附件已成功儲存", "success");
      alert(json.message || "客運須知附件已成功儲存");

      state.isDirty = false;
      state.isSaving = false;

      clearEditor();
      await loadData();
    } catch (error) {
      state.isSaving = false;
      setMessage(error.message || "儲存失敗，請確認資料庫、檔案或權限是否正確", "error");
      updateButtonState();
    }
  };

  const cancelChanges = () => {
    if (state.isDirty && !window.confirm("目前資料已有變動，確定要取消並清除未儲存的變更？")) {
      return;
    }

    clearEditor();
    setMessage("已取消變更", "success");
  };

  els.btnNew?.addEventListener("click", startAdd);
  els.btnDeleteAll?.addEventListener("click", markDeleteAll);
  els.btnCancel?.addEventListener("click", cancelChanges);

  els.btnReload?.addEventListener("click", () => {
    if (state.isDirty && !window.confirm("目前資料已有變動，確定要重新載入並放棄未儲存的變更？")) {
      return;
    }

    location.reload();
  });

  els.btnOpenPdf?.addEventListener("click", () => {
    if (!state.selectedItem?.pdfUrl) return;
    window.open(state.selectedItem.pdfUrl, "_blank", "noopener");
  });

  els.type?.addEventListener("change", () => {
    const type = trimValue(els.type?.value);

    if (["add", "update"].includes(state.mode) && CONFIG.types.includes(type)) {
      const max = getSortMaxForCurrentEditor();
      const current = Number.parseInt(trimValue(els.sortOrder?.value), 10);

      if (!Number.isInteger(current) || current > max) {
        els.sortOrder.value = String(max);
      }
    }

    markDirty();
  });

  [els.date, els.sortOrder].forEach((el) => {
    el?.addEventListener("input", markDirty);
    el?.addEventListener("change", markDirty);
  });

  els.name?.addEventListener("input", () => {
    if (!state.isProgrammaticNameChange) {
      state.nameTouchedByUser = true;
    }

    markDirty();
  });

  els.name?.addEventListener("change", () => {
    if (!state.isProgrammaticNameChange) {
      const normalized = normalizePdfName(els.name.value);

      if (normalized) {
        setNoticeNameValue(normalized, true);
      }
    }

    markDirty();
  });

  els.pdfInput?.addEventListener("change", () => {
    state.selectedPdfFile = els.pdfInput?.files?.[0] || null;
    setFileName(els.pdfSelectedName, state.selectedPdfFile);

    if (state.selectedPdfFile && !state.nameTouchedByUser) {
      const normalized = normalizePdfName(state.selectedPdfFile.name);

      if (normalized) {
        setNoticeNameValue(normalized, false);
      }
    }

    markDirty();
  });

  els.wordInput?.addEventListener("change", () => {
    state.selectedWordFile = els.wordInput?.files?.[0] || null;
    setFileName(els.wordSelectedName, state.selectedWordFile);
    markDirty();
  });

  els.btnClearPdf?.addEventListener("click", () => {
    state.selectedPdfFile = null;

    if (els.pdfInput) {
      els.pdfInput.value = "";
    }

    setFileName(els.pdfSelectedName, null);
    markDirty();
  });

  els.btnClearWord?.addEventListener("click", () => {
    state.selectedWordFile = null;

    if (els.wordInput) {
      els.wordInput.value = "";
    }

    setFileName(els.wordSelectedName, null);
    markDirty();
  });

  els.form?.addEventListener("submit", (event) => {
    event.preventDefault();
    saveNotice();
  });

  window.addEventListener("beforeunload", (event) => {
    if (!state.isDirty || state.isSaving) return;

    event.preventDefault();
    event.returnValue = "";
  });

  clearEditor();

  loadData().catch((error) => {
    console.error("客運須知調整資料載入失敗：", error);

    if (els.tbody) {
      els.tbody.innerHTML = `<tr><td colspan="7">${escapeHtml(error.message || "載入失敗")}</td></tr>`;
    }

    setMessage(error.message || "客運須知資料載入失敗", "error");
  });
});