"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const powers = {
    A: "可正常使用功能",
    B: "停用，需啟用帳號後方可正常使用功能",
    C: "停權，無法登入"
  };

  const els = {
    body: document.getElementById("memberTableBody"),
    keyword: document.getElementById("memberKeyword"),
    save: document.getElementById("memberSave"),
    refresh: document.getElementById("memberRefresh"),
    message: document.getElementById("memberMessage"),
    summary: document.getElementById("memberSummary")
  };

  const state = {
    items: [],
    original: new Map(),
    loading: false
  };

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const apiJson = async (payload) => {
    try {
      const res = await fetch("APTSmemberpower.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => null);
      return data || { ok: false, message: `回傳格式不是 JSON。HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, message: `連線失敗：${err.message}` };
    }
  };

  const setMessage = (text, isError = false) => {
    els.message.textContent = text || "";
    els.message.classList.toggle("is-error", !!isError);
  };

  const codeText = (code) => powers[code] || "未知狀態。";

  const filteredItems = () => {
    const keyword = (els.keyword?.value || "").trim().toLowerCase();
    if (!keyword) return state.items;

    return state.items.filter((item) => {
      const text = `${item.id || ""} ${item.name || ""} ${item.powerCode || ""} ${item.powerText || ""}`.toLowerCase();
      return text.includes(keyword);
    });
  };

  const changedItems = () => state.items
    .filter((item) => String(item.powerCode || "") !== String(state.original.get(item.id) || ""))
    .map((item) => ({ id: item.id, powerCode: item.powerCode }));

  const hasChanges = () => changedItems().length > 0;

  const renderOptions = (selected) => Object.entries(powers).map(([code, text]) => (
    `<option value="${code}"${selected === code ? " selected" : ""}>${code} - ${escapeHtml(text)}</option>`
  )).join("");

  const render = () => {
    const items = filteredItems();
    const changedCount = changedItems().length;

    els.summary.textContent = `顯示 ${items.length} / ${state.items.length} 筆，待儲存 ${changedCount} 筆`;

    if (!items.length) {
      els.body.innerHTML = `<tr><td colspan="4" class="APTSauthpower-empty">目前沒有資料</td></tr>`;
    } else {
      els.body.innerHTML = items.map((item) => {
        const code = String(item.powerCode || "").toUpperCase();
        const changed = code !== String(state.original.get(item.id) || "");
        const rowClass = [
          "APTSauthpower-row",
          changed ? "is-changed" : "",
          code === "B" ? "is-paused" : "",
          code === "C" ? "is-disabled" : ""
        ].filter(Boolean).join(" ");

        return `
          <tr class="${rowClass}" data-id="${escapeHtml(item.id)}">
            <td class="APTSauthpower-id">${escapeHtml(item.id)}</td>
            <td>${escapeHtml(item.name)}</td>
            <td>
              <select class="APTSauthpower-select js-power-select" aria-label="${escapeHtml(item.id)} 狀態">
                ${renderOptions(code)}
              </select>
            </td>
            <td class="APTSauthpower-power-text">${escapeHtml(codeText(code))}</td>
          </tr>
        `;
      }).join("");
    }

    els.save.disabled = state.loading || !hasChanges();
  };

  const loadList = async (message = "", isError = false) => {
    state.loading = true;
    els.save.disabled = true;
    setMessage("資料載入中...");

    const data = await apiJson({ action: "getMembers" });
    state.loading = false;

    if (!data.ok) {
      state.items = [];
      state.original = new Map();
      render();
      setMessage(data.message || "資料載入失敗。", true);
      return;
    }

    state.items = (Array.isArray(data.items) ? data.items : []).map((item) => ({
      id: String(item.id || ""),
      name: String(item.name || ""),
      powerCode: String(item.powerCode || "").toUpperCase(),
      powerText: String(item.powerText || "")
    }));
    state.original = new Map(state.items.map((item) => [item.id, item.powerCode]));
    render();
    setMessage(message, isError);
  };

  const saveChanges = async () => {
    const updates = changedItems();
    if (!updates.length) {
      setMessage("資料未變更。");
      render();
      return;
    }

    state.loading = true;
    els.save.disabled = true;
    setMessage("儲存中...");

    const data = await apiJson({
      action: "updateMemberPower",
      updates
    });

    await loadList(data.message || (data.ok ? "會員狀態已更新。" : "會員狀態更新失敗。"), !data.ok);
  };

  els.keyword.addEventListener("input", render);
  els.refresh.addEventListener("click", () => loadList());
  els.save.addEventListener("click", saveChanges);
  els.body.addEventListener("change", (event) => {
    const select = event.target.closest(".js-power-select");
    if (!select) return;

    const row = select.closest("tr[data-id]");
    const item = state.items.find((record) => record.id === (row?.dataset.id || ""));
    if (!item) return;

    item.powerCode = String(select.value || "").toUpperCase();
    item.powerText = codeText(item.powerCode);
    render();
  });

  window.addEventListener("beforeunload", (event) => {
    if (!hasChanges()) return;
    event.preventDefault();
    event.returnValue = "";
  });

  loadList();
});