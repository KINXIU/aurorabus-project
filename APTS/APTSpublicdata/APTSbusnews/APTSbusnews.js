/* ========================================================================== 
[A 模組資訊]
檔案名稱：APTSbusnews.js
用途：公告調整後臺管理頁
流程：
1) 載入公告日期 / 公告編號選單
2) 新增公告或選擇既有公告
3) 新增公告時不顯示 newsID，由後端依年份自動產生
4) 修改既有公告主資料，newsID 不可修改
5) 新增 / 修改 / 刪除公告附件
6) 主資料儲存 / 取消按鈕依資料狀態啟用，儲存或刪除後回復初始狀態
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);

  const els = {
    dateSelect: $("newsDateSelect"),
    newsSelect: $("newsIdSelect"),
    editor: $("APTSbusnewsEditor"),
    message: $("APTSbusnewsMessage"),

    newsIdField: $("newsIdField"),
    newsDateField: $("newsDateField"),

    newsID: $("newsID"),
    newsdate: $("newsdate"),
    relat: $("relat"),
    summary: $("summary"),
    information: $("information"),

    btnCreateNews: $("btnCreateNews"),
    btnDeleteNews: $("btnDeleteNews"),
    btnSaveNews: $("btnSaveNews"),
    btnReloadNews: $("btnReloadNews"),
    btnCancelNews: $("btnCancelNews"),

    fileList: $("fileList"),
    newFileTitle: $("newFileTitle"),
    newFileInput: $("newFileInput"),
    newFileName: $("newFileName"),
    btnAddFile: $("btnAddFile"),
  };

  let options = [];
  let currentNewsID = "";
  let mode = "idle";
  let originalMain = null;

  const INITIAL_MESSAGE = "請選擇日期或公告編號，或按新增公告";

  const todayDash = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const getMainSnapshot = () => ({
    newsdate: String(els.newsdate?.value || "").trim(),
    relat: String(els.relat?.value || "").trim(),
    summary: String(els.summary?.value || "").trim(),
    information: String(els.information?.value || "").trim(),
  });

  const sameSnapshot = (a, b) => {
    if (!a || !b) return false;

    return (
      String(a.newsdate || "") === String(b.newsdate || "") &&
      String(a.relat || "") === String(b.relat || "") &&
      String(a.summary || "") === String(b.summary || "") &&
      String(a.information || "") === String(b.information || "")
    );
  };

  const createRequiredReady = () => {
    const s = getMainSnapshot();
    return Boolean(s.newsdate && s.summary && s.information);
  };

  const editChanged = () => mode === "edit" && !sameSnapshot(originalMain, getMainSnapshot());

  const newFileDraftChanged = () => Boolean(
    String(els.newFileTitle?.value || "").trim() ||
    els.newFileInput?.files?.length
  );

  const existingFileDraftChanged = () => {
    const cards = els.fileList?.querySelectorAll(".APTSbusnews-file-card") || [];

    for (const card of cards) {
      const titleInput = card.querySelector(".js-file-title");
      const fileInput = card.querySelector(".js-file-input");

      if (titleInput && String(titleInput.value || "").trim() !== String(titleInput.dataset.originalValue || "").trim()) {
        return true;
      }

      if (fileInput?.files?.length) {
        return true;
      }
    }

    return false;
  };

  const createChanged = () => mode === "create" && (
    String(els.newsdate?.value || "").trim() !== todayDash() ||
    String(els.relat?.value || "").trim() ||
    String(els.summary?.value || "").trim() ||
    String(els.information?.value || "").trim() ||
    newFileDraftChanged()
  );

  const hasPendingChanges = () => {
    if (mode === "create") return createChanged();
    if (mode === "edit") return editChanged() || newFileDraftChanged() || existingFileDraftChanged();
    return false;
  };

  const confirmPendingChanges = (message) => {
    if (!hasPendingChanges()) return true;
    return confirm(message);
  };

  const setMessage = (msg, isError = false) => {
    if (!els.message) return;
    els.message.textContent = msg || "";
    els.message.classList.toggle("is-error", !!isError);
  };

  const setButtonDisabled = (button, disabled) => {
    if (!button) return;
    button.disabled = !!disabled;
  };

  const setSelectorsDisabled = (disabled) => {
    if (els.dateSelect) els.dateSelect.disabled = !!disabled;
    if (els.newsSelect) els.newsSelect.disabled = !!disabled;
  };

  const refreshMainActionButtons = () => {
    if (mode === "create") {
      setButtonDisabled(els.btnSaveNews, !createRequiredReady());
      setButtonDisabled(els.btnCancelNews, false);
      setButtonDisabled(els.btnReloadNews, false);
      setButtonDisabled(els.btnDeleteNews, true);
      return;
    }

    if (mode === "edit") {
      const changed = editChanged();
      setButtonDisabled(els.btnSaveNews, !changed);
      setButtonDisabled(els.btnCancelNews, !hasPendingChanges());
      setButtonDisabled(els.btnReloadNews, false);
      setButtonDisabled(els.btnDeleteNews, false);
      return;
    }

    setButtonDisabled(els.btnSaveNews, true);
    setButtonDisabled(els.btnCancelNews, true);
    setButtonDisabled(els.btnReloadNews, true);
    setButtonDisabled(els.btnDeleteNews, true);
  };

  const setFileNameText = (target, file) => {
    if (!target) return;
    const name = file?.name ? String(file.name) : "";
    target.textContent = name;
    target.classList.toggle("is-empty", !name);
  };

  const setNewFileName = () => {
    if (!els.newFileName || !els.newFileInput) return;
    const file = els.newFileInput.files?.[0] || null;
    setFileNameText(els.newFileName, file);
  };

  const setCreateLayout = () => {
    els.newsIdField?.classList.add("is-hidden");
    els.newsDateField?.classList.add("APTSbusnews-field--wide");

    if (els.newsdate) {
      els.newsdate.disabled = false;
      els.newsdate.type = "date";
    }
  };

  const setEditLayout = () => {
    els.newsIdField?.classList.remove("is-hidden");
    els.newsDateField?.classList.remove("APTSbusnews-field--wide");

    if (els.newsdate) {
      els.newsdate.disabled = true;
      els.newsdate.type = "date";
    }
  };

  const apiJson = async (payload) => {
    try {
      const res = await fetch("APTSbusnews.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);

      if (!data) {
        return { ok: false, message: `後端回傳格式錯誤 HTTP ${res.status}` };
      }

      return data;
    } catch (err) {
      return { ok: false, message: `連線失敗：${err.message}` };
    }
  };

  const apiForm = async (formData) => {
    try {
      const res = await fetch("APTSbusnews.php", {
        method: "POST",
        body: formData,
      });

      const data = await res.json().catch(() => null);

      if (!data) {
        return { ok: false, message: `後端回傳格式錯誤 HTTP ${res.status}` };
      }

      return data;
    } catch (err) {
      return { ok: false, message: `連線失敗：${err.message}` };
    }
  };

  const resetAttachmentInputs = () => {
    if (els.newFileTitle) els.newFileTitle.value = "";
    if (els.newFileInput) els.newFileInput.value = "";
    setNewFileName();
  };

  const clearEditor = () => {
    mode = "idle";
    currentNewsID = "";
    originalMain = null;

    els.editor?.classList.add("is-hidden");
    setEditLayout();
    setSelectorsDisabled(false);

    if (els.newsID) els.newsID.value = "";
    if (els.newsdate) {
      els.newsdate.value = "";
      els.newsdate.disabled = true;
    }
    if (els.relat) els.relat.value = "";
    if (els.summary) els.summary.value = "";
    if (els.information) els.information.value = "";
    if (els.fileList) els.fileList.innerHTML = "";

    resetAttachmentInputs();
    refreshMainActionButtons();
  };

  const uniqueDates = () => {
    const set = new Set();

    for (const item of options) {
      const d = String(item.newsdate || "").trim();
      if (d) set.add(d);
    }

    return Array.from(set).sort((a, b) => b.localeCompare(a));
  };

  const rebuildDateSelect = () => {
    if (!els.dateSelect) return;

    const selected = els.dateSelect.value;
    els.dateSelect.innerHTML = `<option value="">請選擇日期</option>`;

    for (const d of uniqueDates()) {
      const opt = document.createElement("option");
      opt.value = d;
      opt.textContent = d;
      els.dateSelect.appendChild(opt);
    }

    if (selected) els.dateSelect.value = selected;
  };

  function rebuildNewsSelect(dateFilter = "") {
    if (!els.newsSelect) return;

    const selected = els.newsSelect.value;
    els.newsSelect.innerHTML = `<option value="">請選擇公告編號</option>`;

    const rows = options
      .filter((item) => !dateFilter || item.newsdate === dateFilter)
      .sort((a, b) => String(b.newsID || "").localeCompare(String(a.newsID || "")));

    for (const item of rows) {
      const opt = document.createElement("option");
      opt.value = item.newsID;
      opt.textContent = `${item.newsID}｜${item.newsdate}`;
      opt.dataset.newsdate = item.newsdate || "";
      els.newsSelect.appendChild(opt);
    }

    if (selected && rows.some((x) => String(x.newsID) === String(selected))) {
      els.newsSelect.value = selected;
    }
  }

  const resetSelectors = () => {
    if (els.dateSelect) els.dateSelect.value = "";

    if (els.newsSelect) {
      rebuildNewsSelect("");
      els.newsSelect.value = "";
    }
  };

  async function loadOptions(opts = {}) {
    const silent = opts.silent === true;

    if (!silent) {
      setMessage("公告選單載入中…");
    }

    const r = await apiJson({ action: "list_options" });

    if (!r.ok) {
      setMessage(r.message || "公告選單載入失敗", true);
      return;
    }

    options = Array.isArray(r.options) ? r.options : [];
    rebuildDateSelect();
    rebuildNewsSelect("");

    if (!silent) {
      setMessage(
        options.length ? INITIAL_MESSAGE : "目前查無公告資料，可按新增公告建立第一筆",
        options.length === 0
      );
    }

    refreshMainActionButtons();
  }

  const returnToInitialState = async (message = INITIAL_MESSAGE, isError = false) => {
    clearEditor();
    resetSelectors();
    await loadOptions({ silent: true });
    setMessage(message, isError);
    refreshMainActionButtons();
  };

  const cancelNews = () => {
    if (mode === "idle") return;

    if (!confirmPendingChanges("確定要取消目前公告操作？尚未儲存的變更將不會保留。")) return;

    clearEditor();
    resetSelectors();
    setMessage(INITIAL_MESSAGE);
  };

  const startCreateMode = () => {
    mode = "create";
    currentNewsID = "";
    originalMain = null;

    resetSelectors();
    setCreateLayout();
    setSelectorsDisabled(true);

    if (els.newsID) els.newsID.value = "";
    if (els.newsdate) {
      els.newsdate.value = todayDash();
      els.newsdate.disabled = false;
    }
    if (els.relat) els.relat.value = "";
    if (els.summary) els.summary.value = "";
    if (els.information) els.information.value = "";
    if (els.fileList) els.fileList.innerHTML = "";

    resetAttachmentInputs();

    els.editor?.classList.remove("is-hidden");
    setMessage("新增公告模式：摘要、詳細資訊與發佈日期填寫完成後即可儲存");
    refreshMainActionButtons();
  };

  const renderFiles = (files) => {
    if (!els.fileList) return;

    const list = Array.isArray(files) ? files : [];
    els.fileList.innerHTML = "";

    if (list.length === 0) return;

    for (const file of list) {
      const card = document.createElement("div");
      card.className = "APTSbusnews-file-card";
      card.dataset.fileId = String(file.id || "");

      const safePath = String(file.data || "");
      const safeName = String(file.dataname || "");
      const fileInputId = `fileInput_${file.id}`;

      card.innerHTML = `
        <h4 class="APTSbusnews-file-title">附件 #${file.sortOrder ?? ""}</h4>

        <div class="APTSbusnews-file-grid">
          <label class="APTSbusnews-file-label">目前路徑</label>
          <div class="APTSbusnews-file-display"><div class="APTSbusnews-file-path">${safePath || "未設定"}</div></div>

          <label class="APTSbusnews-file-label" for="fileTitle_${file.id}">附件標題名稱</label>
          <input id="fileTitle_${file.id}" class="APTSbusnews-input js-file-title" type="text" value="">

          <label class="APTSbusnews-file-label" for="${fileInputId}">重新上傳檔案</label>
          <div class="APTSbusnews-file-choose-wrap">
            <input id="${fileInputId}" class="APTSbusnews-file-input js-file-input" type="file">
            <label class="APTSbusnews-file-choose-btn" for="${fileInputId}">選擇檔案</label>
            <span class="APTSbusnews-file-name-text js-file-name is-empty"></span>
          </div>
        </div>

        <div class="APTSbusnews-file-actions">
          <button class="APTSbusnews-btn js-update-file" type="button">修改附件</button>
          <button class="APTSbusnews-btn APTSbusnews-btn--danger js-delete-file" type="button">刪除附件</button>
        </div>
      `;

      const titleInput = card.querySelector(".js-file-title");
      if (titleInput) {
        titleInput.value = safeName;
        titleInput.dataset.originalValue = safeName;
      }

      els.fileList.appendChild(card);
    }
  };

  const loadDetail = async (newsID) => {
    const id = String(newsID || "").trim();

    if (!id) {
      clearEditor();
      setMessage(INITIAL_MESSAGE);
      return;
    }

    setMessage("公告資料載入中…");

    const r = await apiJson({
      action: "get_detail",
      newsID: id,
    });

    if (!r.ok) {
      await returnToInitialState(r.message || "公告資料載入失敗", true);
      return;
    }

    const news = r.news || {};
    mode = "edit";
    currentNewsID = String(news.newsID || id);

    setEditLayout();
    setSelectorsDisabled(false);

    if (els.newsID) els.newsID.value = currentNewsID;
    if (els.newsdate) {
      els.newsdate.value = String(news.newsdate || "");
      els.newsdate.disabled = true;
    }
    if (els.relat) els.relat.value = String(news.relat || "");
    if (els.summary) els.summary.value = String(news.summary || "");
    if (els.information) els.information.value = String(news.information || "");

    originalMain = getMainSnapshot();

    renderFiles(r.files || []);
    resetAttachmentInputs();

    els.editor?.classList.remove("is-hidden");
    setMessage("公告資料已載入");
    refreshMainActionButtons();
  };

  const validateMain = () => {
    if (mode === "idle") {
      setMessage("請先選擇公告或新增公告", true);
      return false;
    }

    if (mode === "edit" && !currentNewsID) {
      setMessage("請先選擇公告", true);
      return false;
    }

    if (!String(els.newsdate?.value || "").trim()) {
      setMessage("發布日期不可空白", true);
      els.newsdate?.focus();
      return false;
    }

    if (!String(els.summary?.value || "").trim()) {
      setMessage("摘要不可空白", true);
      els.summary?.focus();
      return false;
    }

    if (!String(els.information?.value || "").trim()) {
      setMessage("詳細資訊不可空白", true);
      els.information?.focus();
      return false;
    }

    if (mode === "edit" && !editChanged()) {
      setMessage("公告資料未變動，不需要儲存", true);
      return false;
    }

    return true;
  };

  const saveNews = async () => {
    if (!validateMain()) return;

    setButtonDisabled(els.btnSaveNews, true);

    const payload = {
      action: mode === "create" ? "create_news" : "update_main",
      newsID: currentNewsID,
      newsdate: String(els.newsdate?.value || "").trim(),
      relat: String(els.relat?.value || "").trim(),
      summary: String(els.summary?.value || "").trim(),
      information: String(els.information?.value || "").trim(),
    };

    const r = await apiJson(payload);

    if (!r.ok) {
      await returnToInitialState(r.message || "公告資料儲存失敗", true);
      return;
    }

    await returnToInitialState(r.message || "公告資料已成功儲存");
  };

  const deleteNews = async () => {
    if (mode !== "edit" || !currentNewsID) {
      setMessage("請先選擇要刪除的公告", true);
      return;
    }

    const ok = confirm(`確定要刪除公告 ${currentNewsID}？\n此動作會刪除公告主資料與該公告全部附件資料。`);
    if (!ok) return;

    const r = await apiJson({
      action: "delete_news",
      newsID: currentNewsID,
    });

    if (!r.ok) {
      await returnToInitialState(r.message || "公告刪除失敗", true);
      return;
    }

    await returnToInitialState(r.message || "公告已成功刪除");
  };

  const reloadNews = async () => {
    if (mode === "idle") {
      await returnToInitialState(INITIAL_MESSAGE);
      return;
    }

    if (mode === "create") {
      startCreateMode();
      return;
    }

    if (mode === "edit" && currentNewsID) {
      await loadDetail(currentNewsID);
      return;
    }

    await returnToInitialState(INITIAL_MESSAGE);
  };

  const refreshPage = () => {
    window.location.reload();
  };

  const handleReloadButtonClick = async () => {
    if (!confirmPendingChanges("目前公告尚未完成，重新載入後尚未儲存的變更將不會保留。確定要重新載入？")) return;

    await reloadNews();

    window.setTimeout(() => {
      refreshPage();
    }, 60);
  };

  const addFile = async () => {
    if (mode === "create") {
      setMessage("新增公告請先按儲存，產生公告編號後才能新增附件", true);
      return;
    }

    if (!currentNewsID) {
      setMessage("請先選擇公告", true);
      return;
    }

    const title = String(els.newFileTitle?.value || "").trim();
    const file = els.newFileInput?.files?.[0] || null;

    if (!file) {
      setMessage("新增附件需選擇檔案", true);
      return;
    }

    if (!title) {
      setMessage("新增附件需輸入附件標題名稱", true);
      els.newFileTitle?.focus();
      return;
    }

    const fd = new FormData();
    fd.append("action", "add_file");
    fd.append("newsID", currentNewsID);
    fd.append("dataname", title);
    fd.append("file", file);

    const r = await apiForm(fd);

    if (!r.ok) {
      setMessage(r.message || "新增附件失敗", true);
      return;
    }

    resetAttachmentInputs();
    setMessage("附件已成功新增");
    await loadDetail(currentNewsID);
  };

  const updateFile = async (card) => {
    const fileID = String(card?.dataset?.fileId || "").trim();

    if (!fileID) {
      setMessage("附件 id 遺失", true);
      return;
    }

    const title = String(card.querySelector(".js-file-title")?.value || "").trim();
    const file = card.querySelector(".js-file-input")?.files?.[0] || null;

    if (!title) {
      setMessage("附件標題名稱不可空白", true);
      card.querySelector(".js-file-title")?.focus();
      return;
    }

    const fd = new FormData();
    fd.append("action", "update_file");
    fd.append("fileID", fileID);
    fd.append("dataname", title);

    if (file) fd.append("file", file);

    const r = await apiForm(fd);

    if (!r.ok) {
      setMessage(r.message || "修改附件失敗", true);
      return;
    }

    setMessage("附件已成功修改");
    await loadDetail(currentNewsID);
  };

  const deleteFile = async (card) => {
    const fileID = String(card?.dataset?.fileId || "").trim();

    if (!fileID) {
      setMessage("附件 id 遺失", true);
      return;
    }

    const ok = confirm("確定要刪除此附件資料？刪除後該筆附件資料會從 SQL 移除");
    if (!ok) return;

    const r = await apiJson({
      action: "delete_file",
      fileID,
    });

    if (!r.ok) {
      setMessage(r.message || "刪除附件失敗", true);
      return;
    }

    setMessage("附件已成功刪除");
    await loadDetail(currentNewsID);
  };

  els.btnCreateNews?.addEventListener("click", startCreateMode);
  els.btnDeleteNews?.addEventListener("click", deleteNews);

  els.dateSelect?.addEventListener("change", () => {
    const date = els.dateSelect.value;
    rebuildNewsSelect(date);
    clearEditor();

    if (date) {
      setMessage("請從公告編號下拉選單選擇該日期的公告，或按新增公告建立新公告");
    } else {
      setMessage(INITIAL_MESSAGE);
    }
  });

  els.newsSelect?.addEventListener("change", async () => {
    const newsID = els.newsSelect.value;
    const selected = options.find((x) => String(x.newsID) === String(newsID));

    if (selected && els.dateSelect) {
      els.dateSelect.value = selected.newsdate || "";
      rebuildNewsSelect(selected.newsdate || "");
      els.newsSelect.value = newsID;
    }

    await loadDetail(newsID);
  });

  for (const input of [els.newsdate, els.relat, els.summary, els.information]) {
    input?.addEventListener("input", refreshMainActionButtons);
    input?.addEventListener("change", refreshMainActionButtons);
  }

  els.btnSaveNews?.addEventListener("click", saveNews);
  els.btnReloadNews?.addEventListener("click", handleReloadButtonClick);
  els.btnCancelNews?.addEventListener("click", cancelNews);
  els.btnAddFile?.addEventListener("click", addFile);
  els.newFileTitle?.addEventListener("input", refreshMainActionButtons);
  els.newFileInput?.addEventListener("change", () => {
    setNewFileName();
    refreshMainActionButtons();
  });

  els.fileList?.addEventListener("input", (e) => {
    if (e.target.closest(".js-file-title")) {
      refreshMainActionButtons();
    }
  });

  els.fileList?.addEventListener("change", (e) => {
    const input = e.target.closest(".js-file-input");
    if (!input) return;

    const card = input.closest(".APTSbusnews-file-card");
    const nameEl = card?.querySelector(".js-file-name");
    const file = input.files?.[0] || null;

    if (nameEl) setFileNameText(nameEl, file);
    refreshMainActionButtons();
  });

  els.fileList?.addEventListener("click", async (e) => {
    const updateBtn = e.target.closest(".js-update-file");
    const deleteBtn = e.target.closest(".js-delete-file");
    const card = e.target.closest(".APTSbusnews-file-card");

    if (updateBtn) {
      await updateFile(card);
      return;
    }

    if (deleteBtn) {
      await deleteFile(card);
    }
  });

  window.addEventListener("beforeunload", (e) => {
    if (!hasPendingChanges()) return;
    e.preventDefault();
    e.returnValue = "";
  });

  setNewFileName();
  clearEditor();
  loadOptions();
});