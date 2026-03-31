/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] lostfind.js | 失物招領列表（15/頁 + 分頁 + 篩選查詢）        */ // 模組註解-資訊
/* 流程：fetch lostfind.php → render → 篩選（AND + includes邏輯）→ 分頁      */ // 模組註解-流程
/* 篩選：日期精確比對、物品/特徵包含比對；未達15筆鎖定分頁按鈕               */ // 模組註解-篩選
/* 原則：本檔只負責失物招領列表渲染與分頁；不改動資料來源                     */ // 模組註解-原則
/* ========================================================================== */ // 模組註解-框線

document.addEventListener("DOMContentLoaded", async () => { // 入口：DOM 完成

  async function loadLostList(jsonPath) { // 共用：載入失物陣列
    const res = await fetch(jsonPath, { cache: "no-store" }); // fetch（禁快取）
    if (!res.ok) throw new Error("讀取 lostfind.php 失敗：" + res.status); // HTTP 檢查
    const data = await res.json(); // 轉 JSON
    const payload = data?.data || data; // 相容 C# 包 data
    const list = payload["失物招領"]; // 取陣列
    if (!Array.isArray(list)) throw new Error("結構錯誤：找不到「失物招領」陣列"); // 結構檢查
    return list; // 回傳
  } // loadLostList 結束

  const tbody        = document.getElementById("lostTbody");        // 列表 tbody
  const countEl      = document.getElementById("lostCount");        // 顯示筆數
  const prevBtn      = document.getElementById("prevBtn");          // 上一頁
  const nextBtn      = document.getElementById("nextBtn");          // 下一頁
  const inDate       = document.getElementById("filterDate");       // 篩選：日期（date input）
  const inItem       = document.getElementById("filterItem");       // 篩選：物品（text input）
  const inStyle      = document.getElementById("filterStyle");      // 篩選：特徵（text input）
  const searchBtn    = document.getElementById("filterSearchBtn");  // 查詢按鈕
  const resetBtn     = document.getElementById("filterResetBtn");   // 重置按鈕

  if (!tbody || !prevBtn || !nextBtn) return; // 防呆

  const PAGE_SIZE = 15; // 每頁筆數（含以下鎖定分頁）
  let page = 0;         // 目前頁
  let list = [];        // 全部原始資料
  let filtered = [];    // 篩選後資料

  /* ── 禁用按鈕 ── */
  function setDisabled(btn, disabled) { // 統一禁用樣式
    btn.disabled = disabled;
    btn.style.pointerEvents = disabled ? "none" : "auto";
    btn.style.opacity       = disabled ? "0.4"  : "1";
    btn.style.cursor        = disabled ? "not-allowed" : "pointer";
  } // setDisabled 結束

  /* ── 更新分頁按鈕：未達15筆（含）一律鎖定 ── */
  function updateButtons() { // 更新按鈕狀態
    const total = filtered.length; // 篩選後總筆數
    if (total <= PAGE_SIZE) { // 15筆以下（含）：全部鎖定
      setDisabled(prevBtn, true);
      setDisabled(nextBtn, true);
      return;
    }
    const maxPage = Math.floor((total - 1) / PAGE_SIZE); // 最大頁碼
    setDisabled(prevBtn, page === 0);           // 第一頁鎖上一頁
    setDisabled(nextBtn, page === maxPage);     // 最後頁鎖下一頁
  } // updateButtons 結束

  /* ── 渲染一頁 ── */
  function render() { // 渲染
    const total = filtered.length; // 篩選後筆數
    const start = page * PAGE_SIZE;
    const end   = Math.min(start + PAGE_SIZE, total);
    const rows  = filtered.slice(start, end);
    tbody.innerHTML = ""; // 清空

    if (total === 0) { // 查無紀錄
      tbody.innerHTML = `<tr><td colspan="5" class="lostfind-empty">查無紀錄</td></tr>`;
      if (countEl) { // 查無紀錄：頁數結構不變，筆數顯示0
        countEl.textContent = "第 1 頁，共 1 頁，本頁顯示 15 筆資料，共 0 筆資料符合查詢條件";
      }
      setDisabled(prevBtn, true);
      setDisabled(nextBtn, true);
      return;
    }

    for (const x of rows) { // 逐筆渲染
      const tr = document.createElement("tr");
      // 日期轉換：yyyy-mm-dd → yyyy/mm/dd 顯示
      const dateDisplay = (x.lostfinddate ?? "").replace(/-/g, "/");
      tr.innerHTML = `
        <td>${x.lostfindID   ?? ""}</td>
        <td>${dateDisplay}</td>
        <td>${x.finditems    ?? ""}</td>
        <td class="td-summary">${x.itemsstyle ?? ""}</td>
        <td>${x.mainstaname  ?? ""}</td>
      `;
      tbody.appendChild(tr);
    } // for 結束

    if (countEl) { // 筆數顯示：第X頁，共X頁，本頁顯示15筆，共X筆
      const totalPages = Math.ceil(total / PAGE_SIZE); // 總頁數
      const currentPage = page + 1; // 顯示用頁碼（從1起）
      countEl.textContent =
        `第 ${currentPage} 頁，共 ${totalPages} 頁，本頁顯示 15 筆資料，共 ${total} 筆資料符合查詢條件`;
    }

    updateButtons(); // 更新分頁按鈕
  } // render 結束

  /* ── 套用篩選（AND 邏輯）── */
  function applyFilter() { // 篩選主邏輯
    const vDate  = inDate  ? inDate.value.trim()  : ""; // 日期：yyyy-mm-dd 精確比對
    const vItem  = inItem  ? inItem.value.trim()  : ""; // 物品：包含比對（不分大小寫）
    const vStyle = inStyle ? inStyle.value.trim() : ""; // 特徵：包含比對（不分大小寫）

    filtered = list.filter(x => { // 逐筆比對（AND）
      if (vDate && (x.lostfinddate ?? "") !== vDate) return false; // 日期精確比對
      if (vItem && !(x.finditems  ?? "").toLowerCase().includes(vItem.toLowerCase()))  return false; // 物品包含
      if (vStyle && !(x.itemsstyle ?? "").toLowerCase().includes(vStyle.toLowerCase())) return false; // 特徵包含
      return true;
    });

    page = 0;  // 重置頁碼
    render();  // 重新渲染
  } // applyFilter 結束

  /* ── 重置篩選 ── */
  function resetFilter() { // 清空所有條件
    if (inDate) {
      inDate.value = "";
      inDate.removeAttribute("data-has-value"); // 清除顏色狀態
    }
    if (inItem)  inItem.value  = "";
    if (inStyle) inStyle.value = "";
    filtered = list; // 還原全部資料
    page = 0;
    render();
  } // resetFilter 結束

  /* ── 主流程 ── */
  try {
    list = await loadLostList("lostfind.php"); // 讀 PHP 導出之虛擬 JSON
    filtered = list; // 初始無篩選

    // 確保日期欄初始為空（不預設今天）
    if (inDate) {
      inDate.value = "";
      inDate.removeAttribute("data-has-value");
    }

    render(); // 初次渲染

    // 日期 input 顏色狀態同步（有值時全色，空白時淡色）
    if (inDate) {
      inDate.addEventListener("change", () => {
        if (inDate.value) {
          inDate.setAttribute("data-has-value", "true");
        } else {
          inDate.removeAttribute("data-has-value");
        }
        applyFilter();
      });
    }

    // 查詢事件
    if (searchBtn) searchBtn.addEventListener("click", applyFilter);
    // 重置
    if (resetBtn) resetBtn.addEventListener("click", resetFilter);

    // 分頁事件
    prevBtn.addEventListener("click", () => {
      if (prevBtn.disabled) return;
      if (page > 0) { page--; render(); }
    });
    nextBtn.addEventListener("click", () => {
      if (nextBtn.disabled) return;
      const maxPage = Math.floor((filtered.length - 1) / PAGE_SIZE);
      if (page < maxPage) { page++; render(); }
    });

  } catch (err) { // 載入失敗
    console.error("失物招領載入失敗：", err);
    tbody.innerHTML = `<tr><td colspan="5">失物招領資料載入失敗</td></tr>`;
    if (countEl) countEl.textContent = "失物招領資料載入失敗";
    setDisabled(prevBtn, true);
    setDisabled(nextBtn, true);
  }

}); // DOMContentLoaded 結束
/* ========================================================================== */ // 模組註解-框線