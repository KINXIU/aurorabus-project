"use strict";

document.addEventListener("DOMContentLoaded", () => {
  /* ------------------------------------------------------------------------
     [A] Constants And Elements
     ------------------------------------------------------------------------ */

  const MODULE_FILE = {
    titleDefault: "公司簡介",
    fixedPdfName: "introduction.pdf",
    fixedWordName: "introduction.docx",
    fixedTxtName: "introduction.txt",
    pdfUrl: "../../../introduction/introduction.pdf",
    wordUrl: "../../../introduction/introduction.docx",
    txtUrl: "../../../introduction/introduction.txt",
    saveUrl: "APTSintroduction.php",
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    form: $("termsForm"),
    title: $("termsTitle"),
    statusText: $("statusText"),
    pdfExistState: $("pdfExistState"),
    wordExistState: $("wordExistState"),
    txtExistState: $("txtExistState"),
    txtPreview: $("txtPreview"),
    txtPreviewState: $("txtPreviewState"),
    pdfInput: $("pdfInput"),
    wordInput: $("wordInput"),
    pdfSelectedName: $("pdfSelectedName"),
    wordSelectedName: $("wordSelectedName"),
    btnMarkDelete: $("btnMarkDelete"),
    btnClearPdf: $("btnClearPdf"),
    btnClearWord: $("btnClearWord"),
    btnSave: $("btnSave"),
    btnReload: $("btnReload"),
    btnCancel: $("btnCancel"),
    message: $("termsMessage"),
  };

  const state = {
    selectedPdfFile: null,
    selectedWordFile: null,
    deleteMarked: false,
    isDirty: false,
    isValid: false,
    initialPdfExists: true,
    initialWordExists: true,
    initialTxtExists: true,
    isSaving: false,
  };

  /* ------------------------------------------------------------------------
     [B] Utility
     ------------------------------------------------------------------------ */

  const hasPdfExtension = (file) => /\.pdf$/i.test(String(file?.name || ""));

  const hasDocxExtension = (file) => /\.docx$/i.test(String(file?.name || ""));

  const isUploadPairSelected = () => Boolean(state.selectedPdfFile && state.selectedWordFile);

  const isPartialUpload = () => Boolean(state.selectedPdfFile) !== Boolean(state.selectedWordFile);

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

  const setTxtPreview = (text = "", status = "尚未讀取", type = "") => {
    if (els.txtPreview) {
      els.txtPreview.value = text;
    }

    if (els.txtPreviewState) {
      els.txtPreviewState.textContent = status;
      els.txtPreviewState.classList.toggle("is-dirty", type === "dirty");
      els.txtPreviewState.classList.toggle("is-delete", type === "error");
    }
  };

  const fetchJson = async (url, options = {}) => {
    const response = await fetch(url, {
      cache: "no-store",
      ...options,
    });

    const rawText = await response.text();
    let data = null;

    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(rawText.trim() || "公司簡介摘要讀取失敗");
    }

    if (!response.ok || !data.ok) {
      throw new Error(data.message || "公司簡介摘要讀取失敗");
    }

    return data;
  };

  const markDirty = () => {
    state.isDirty = true;
  };

  const parseSaveResponse = (text) => {
    const raw = String(text || "").trim();

    if (raw.startsWith("OK|")) {
      return { ok: true, message: raw.slice(3) || "公司簡介已成功儲存" };
    }

    if (raw.startsWith("ERR|")) {
      return { ok: false, message: raw.slice(4) || "儲存失敗，請確認檔案是否存在或權限是否正確" };
    }

    return { ok: false, message: raw || "儲存失敗，請確認檔案是否存在或權限是否正確" };
  };

  /* ------------------------------------------------------------------------
     [C] Validation And Button State
     ------------------------------------------------------------------------ */

  const validateState = () => {
    if (state.selectedPdfFile && !hasPdfExtension(state.selectedPdfFile)) {
      return { valid: false, message: "PDF 重新上傳僅接受 .pdf" };
    }

    if (state.selectedWordFile && !hasDocxExtension(state.selectedWordFile)) {
      return { valid: false, message: "Word 重新上傳僅接受 .docx" };
    }

    if (state.deleteMarked && !isUploadPairSelected()) {
      return { valid: false, message: "刪除後必須重新上傳 PDF 與 Word 公司簡介檔案" };
    }

    if (isPartialUpload()) {
      return { valid: false, message: "請同時上傳 PDF 與 Word 公司簡介檔案" };
    }

    if (!state.initialPdfExists && !state.selectedPdfFile) {
      return { valid: false, message: "公司簡介 PDF 不得為空" };
    }

    if (!state.initialWordExists && !state.selectedWordFile) {
      return { valid: false, message: "公司簡介 Word 原始檔不得為空" };
    }

    if (!state.initialTxtExists && !state.selectedWordFile) {
      return { valid: false, message: "公司簡介 TXT 摘要檔需由 Word 重新產生" };
    }

    if (!state.selectedPdfFile && !state.selectedWordFile && !state.deleteMarked) {
      return { valid: false, message: "請同時上傳 PDF 與 Word 公司簡介檔案" };
    }

    return { valid: true, message: "" };
  };

  const updateButtonState = () => {
    const validation = validateState();

    state.isValid = validation.valid;

    if (els.btnSave) {
      els.btnSave.disabled = state.isSaving || !state.isDirty || !validation.valid;
    }

    if (els.btnCancel) {
      els.btnCancel.disabled = state.isSaving || !state.isDirty;
    }

    if (els.btnReload) {
      els.btnReload.disabled = state.isSaving;
    }

    if (els.btnMarkDelete) {
      els.btnMarkDelete.disabled = state.isSaving || state.deleteMarked;
    }

    if (els.btnClearPdf) {
      els.btnClearPdf.disabled = state.isSaving || !state.selectedPdfFile;
    }

    if (els.btnClearWord) {
      els.btnClearWord.disabled = state.isSaving || !state.selectedWordFile;
    }

    updateStatusText(validation);
  };

  const updateStatusText = (validation = validateState()) => {
    if (!els.statusText) return;

    els.statusText.classList.toggle("is-dirty", state.isDirty && !state.deleteMarked);
    els.statusText.classList.toggle("is-delete", state.deleteMarked);

    if (state.deleteMarked) {
      els.statusText.textContent = "已標記刪除，請重新上傳 PDF 與 Word";
      return;
    }

    if (!state.isDirty) {
      els.statusText.textContent = "尚未變更";
      return;
    }

    els.statusText.textContent = validation.valid ? "已變更，尚未儲存" : validation.message;
  };

  /* ------------------------------------------------------------------------
     [D] Initial File Loading
     ------------------------------------------------------------------------ */

  const checkFileExists = async (url) => {
    try {
      const response = await fetch(`${url}?t=${Date.now()}`, {
        method: "HEAD",
        cache: "no-store",
      });

      return response.ok;
    } catch {
      return true;
    }
  };

  const setExistBadge = (target, exists, label) => {
    if (!target) return;

    target.textContent = exists ? `${label} 已存在` : `${label} 不存在`;
    target.classList.toggle("is-missing", !exists);
  };

  const loadOfficialSummaryText = async () => {
    if (!state.initialTxtExists) {
      setTxtPreview("", "TXT 不存在", "error");
      return;
    }

    try {
      const data = await fetchJson(`${MODULE_FILE.saveUrl}?action=getSummaryText&t=${Date.now()}`);
      setTxtPreview(data.text || "", data.text ? "已讀取正式公司簡介摘要" : "TXT 無文字", data.text ? "" : "error");
    } catch (error) {
      setTxtPreview("", error.message || "公司簡介摘要讀取失敗", "error");
    }
  };

  const previewSelectedWordText = async () => {
    if (!state.selectedWordFile) {
      await loadOfficialSummaryText();
      return;
    }

    if (!hasDocxExtension(state.selectedWordFile)) {
      setTxtPreview("", "請選擇 .docx 檔", "error");
      return;
    }

    setTxtPreview("", "讀取新 Word 中", "dirty");

    const formData = new FormData();
    formData.append("wordFile", state.selectedWordFile, state.selectedWordFile.name);

    try {
      const data = await fetchJson(`${MODULE_FILE.saveUrl}?action=previewSummaryText`, {
        method: "POST",
        body: formData,
      });

      setTxtPreview(data.text || "", data.text ? "新公司簡介摘要預覽" : "Word 無可擷取文字", data.text ? "dirty" : "error");
    } catch (error) {
      setTxtPreview("", error.message || "公司簡介摘要讀取失敗", "error");
    }
  };

  const loadInitialState = async () => {
    const [pdfExists, wordExists, txtExists] = await Promise.all([
      checkFileExists(MODULE_FILE.pdfUrl),
      checkFileExists(MODULE_FILE.wordUrl),
      checkFileExists(MODULE_FILE.txtUrl),
    ]);

    state.initialPdfExists = pdfExists;
    state.initialWordExists = wordExists;
    state.initialTxtExists = txtExists;

    if (els.title) {
      els.title.value = MODULE_FILE.titleDefault;
    }

    setExistBadge(els.pdfExistState, pdfExists, MODULE_FILE.fixedPdfName);
    setExistBadge(els.wordExistState, wordExists, MODULE_FILE.fixedWordName);
    setExistBadge(els.txtExistState, txtExists, MODULE_FILE.fixedTxtName);

    if (!pdfExists || !wordExists || !txtExists) {
      setMessage("正式公司簡介檔案需 PDF、Word 與 TXT 摘要檔完整存在，請重新上傳 PDF 與 Word 讓系統重建 TXT", "error");
    } else {
      setMessage("");
    }

    await loadOfficialSummaryText();
    updateButtonState();
  };

  /* ------------------------------------------------------------------------
     [E] Field Actions
     ------------------------------------------------------------------------ */

  const handlePdfChange = () => {
    state.selectedPdfFile = els.pdfInput?.files?.[0] || null;
    setFileName(els.pdfSelectedName, state.selectedPdfFile);
    markDirty();
    updateButtonState();
  };

  const handleWordChange = async () => {
    state.selectedWordFile = els.wordInput?.files?.[0] || null;
    setFileName(els.wordSelectedName, state.selectedWordFile);
    markDirty();
    updateButtonState();
    await previewSelectedWordText();
  };

  const clearPdf = () => {
    if (els.pdfInput) els.pdfInput.value = "";
    state.selectedPdfFile = null;
    setFileName(els.pdfSelectedName, null);
    markDirty();
    updateButtonState();
  };

  const clearWord = async () => {
    if (els.wordInput) els.wordInput.value = "";
    state.selectedWordFile = null;
    setFileName(els.wordSelectedName, null);
    markDirty();
    updateButtonState();
    await loadOfficialSummaryText();
  };

  const markDelete = () => {
    state.deleteMarked = true;
    markDirty();
    setMessage("刪除後必須重新上傳 PDF 與 Word 公司簡介檔案", "error");
    updateButtonState();
  };

  const cancelChanges = async () => {
    if (state.isDirty) {
      const confirmed = window.confirm("目前資料已有變動，確定要取消並清除未儲存的變更嗎？");

      if (!confirmed) {
        return;
      }
    }

    state.selectedPdfFile = null;
    state.selectedWordFile = null;
    state.deleteMarked = false;
    state.isDirty = false;
    state.isSaving = false;

    if (els.title) els.title.value = MODULE_FILE.titleDefault;
    if (els.pdfInput) els.pdfInput.value = "";
    if (els.wordInput) els.wordInput.value = "";

    setFileName(els.pdfSelectedName, null);
    setFileName(els.wordSelectedName, null);
    setMessage("已取消變更", "success");
    await loadOfficialSummaryText();
    alert("已取消變更");
    updateButtonState();
  };

  /* ------------------------------------------------------------------------
     [F] Save Flow
     ------------------------------------------------------------------------ */

  const buildSaveFormData = () => {
    const formData = new FormData();

    formData.append("deleteMarked", state.deleteMarked ? "1" : "0");

    if (state.selectedPdfFile) {
      formData.append("pdfFile", state.selectedPdfFile, state.selectedPdfFile.name);
    }

    if (state.selectedWordFile) {
      formData.append("wordFile", state.selectedWordFile, state.selectedWordFile.name);
    }

    return formData;
  };

  const saveTerms = async () => {
    const validation = validateState();

    if (!validation.valid) {
      setMessage(validation.message, "error");
      updateButtonState();
      return;
    }

    state.isSaving = true;
    setMessage("儲存中...");
    updateButtonState();

    try {
      const response = await fetch(MODULE_FILE.saveUrl, {
        method: "POST",
        body: buildSaveFormData(),
      });

      const result = parseSaveResponse(await response.text());

      if (!response.ok || !result.ok) {
        throw new Error(result.message);
      }

      setMessage(result.message || "公司簡介已成功儲存", "success");
      alert("公司簡介已成功儲存");
      location.reload();
    } catch (error) {
      state.isSaving = false;
      setMessage(error.message || "儲存失敗，請確認檔案是否存在或權限是否正確", "error");
      updateButtonState();
    }
  };

  /* ------------------------------------------------------------------------
     [G] Event Binding
     ------------------------------------------------------------------------ */

  els.pdfInput?.addEventListener("change", handlePdfChange);
  els.wordInput?.addEventListener("change", handleWordChange);
  els.btnClearPdf?.addEventListener("click", clearPdf);
  els.btnClearWord?.addEventListener("click", clearWord);
  els.btnMarkDelete?.addEventListener("click", markDelete);
  els.btnCancel?.addEventListener("click", cancelChanges);
  els.btnReload?.addEventListener("click", () => {
    if (state.isDirty) {
      const confirmed = window.confirm("目前資料已有變動，確定要重新載入並放棄未儲存的變更嗎？");

      if (!confirmed) {
        return;
      }
    }

    location.reload();
  });

  els.form?.addEventListener("submit", (event) => {
    event.preventDefault();
    saveTerms();
  });

  window.addEventListener("beforeunload", (event) => {
    if (!state.isDirty || state.isSaving) return;
    event.preventDefault();
    event.returnValue = "";
  });

  setFileName(els.pdfSelectedName, null);
  setFileName(els.wordSelectedName, null);
  loadInitialState();
});
