/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] lostfind.js | 失物招領列表（15/頁 + 分頁按鈕禁用） */ // 模組註解-資訊
/* 流程：fetch lostfind.php（PHP 導出之虛擬 JSON） → render → updateButtons → 綁 prev/next */ // 模組註解-流程
/* 資料：依頁面需求讀取對應 JSON/TXT（禁快取） */ // 模組註解-資料
/* 原則：本檔只負責失物招領列表渲染與分頁；不改動資料來源 */ // 模組註解-原則
/* ========================================================================== */ // 模組註解-框線

document.addEventListener("DOMContentLoaded", async () => { // 入口：DOM 完成
  async function loadLostList(jsonPath) { // 共用：載入失物陣列
    const res = await fetch(jsonPath, { cache: "no-store" }); // fetch（禁快取）
    if (!res.ok) throw new Error("讀取 lostfind.php 失敗：" + res.status); // HTTP 檢查
    const data = await res.json(); // 轉 JSON
    const list = data["失物招領"]; // 取陣列：失物招領
    if (!Array.isArray(list)) throw new Error("結構錯誤：找不到「失物招領」陣列"); // 結構檢查
    return list; // 回傳
  } // loadLostList 結束

  const tbody = document.getElementById("lostTbody"); // 列表 tbody
  if (!tbody) return; // 不在本頁就結束

  const countEl = document.getElementById("lostCount"); // 顯示筆數
  const prevBtn = document.getElementById("prevBtn"); // 上一頁
  const nextBtn = document.getElementById("nextBtn"); // 下一頁

  if (!prevBtn || !nextBtn) { // 防呆：缺按鈕
    console.error("找不到 prevBtn/nextBtn，請確認 HTML id 是否正確", { prevBtn, nextBtn }); // 印錯誤
    return; // 結束
  } // 防呆結束

  const PAGE_SIZE = 15; // 每頁筆數
  let page = 0; // 目前頁
  let list = []; // 全部資料

  function setDisabled(btn, disabled) { // 統一禁用樣式
    btn.disabled = disabled; // 原生 disabled
    btn.toggleAttribute("disabled", disabled); // 額外保險
    btn.style.pointerEvents = disabled ? "none" : "auto"; // 阻擋點擊
    btn.style.opacity = disabled ? "0.4" : "1"; // 透明度
    btn.style.cursor = disabled ? "not-allowed" : "pointer"; // 游標
  } // setDisabled 結束

  function updateButtons() { // 更新按鈕狀態
    const total = list.length; // 總筆數
    if (total <= PAGE_SIZE) { // 不滿一頁
      setDisabled(prevBtn, true); // 全禁用
      setDisabled(nextBtn, true); // 全禁用
      return; // 結束
    } // if 結束
    const maxPage = Math.floor((total - 1) / PAGE_SIZE); // 最大頁
    setDisabled(prevBtn, page === 0); // 第一頁禁上一頁
    setDisabled(nextBtn, page === maxPage); // 最後頁禁下一頁
  } // updateButtons 結束

  function render() { // 渲染一頁
    const total = list.length; // 總筆數
    const start = page * PAGE_SIZE; // 起始
    const end = Math.min(start + PAGE_SIZE, total); // 結束
    const rows = list.slice(start, end); // 當頁
    tbody.innerHTML = ""; // 清空

    for (const x of rows) { // 逐筆渲染
      const tr = document.createElement("tr"); // 建 row
      tr.innerHTML = ` 
        <td>${x.lostfindID ?? ""}</td>
        <td>${x.lostfinddate ?? ""}</td>
        <td>${x.finditems ?? ""}</td>
        <td class="td-summary">${x.itemsstyle ?? ""}</td>
        <td>${x.mainstaname ?? ""}</td>
      `; // 模板：失物列
      tbody.appendChild(tr); // 插入
    } // for 結束

    if (countEl) { // 若有筆數欄
      countEl.textContent = `本頁顯示 15 筆資料，共顯示 ${total} 筆資料`; // 顯示筆數
    } // countEl 結束

    updateButtons(); // 更新按鈕
    console.log("[lostfind]", { total, page, prevDisabled: prevBtn.disabled, nextDisabled: nextBtn.disabled }); // debug
  } // render 結束

  try { // try：載入
    list = await loadLostList("lostfind.php"); // 讀 PHP 導出之虛擬 JSON
    render(); // 初次渲染

    prevBtn.addEventListener("click", () => { // 上一頁事件
      if (prevBtn.disabled) return; // 禁用就不動
      if (page > 0) { // 可往前
        page--; // 頁碼-1
        render(); // 重畫
      } // if 結束
    }); // 事件結束

    nextBtn.addEventListener("click", () => { // 下一頁事件
      if (nextBtn.disabled) return; // 禁用就不動
      const maxPage = Math.floor((list.length - 1) / PAGE_SIZE); // 最大頁
      if (page < maxPage) { // 可往後
        page++; // 頁碼+1
        render(); // 重畫
      } // if 結束
    }); // 事件結束
  } catch (err) { // catch：失敗
    console.error("失物招領載入失敗：", err); // 印錯誤
    tbody.innerHTML = `<tr><td colspan="5">失物招領資料載入失敗</td></tr>`; // 顯示錯誤列
    if (countEl) countEl.textContent = err.message; // 顯示錯誤訊息
    setDisabled(prevBtn, true); // 禁用上一頁
    setDisabled(nextBtn, true); // 禁用下一頁
  } // try/catch 結束
}); // DOMContentLoaded 結束
/* ========================================================================== */ // 模組註解-框線