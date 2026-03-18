/* ========================================================================== 
   [A 模組資訊] busnews.js | 公告資訊：首頁 Top8 + 公告列表頁（分頁）
   功能：
   - 首頁：渲染公告 Top8（tbody#newsBodytop8）
   - 列表頁：渲染公告列表（tbody#newsTbody），並提供上一頁/下一頁
   資料：
   - JSON Key：公告資訊
   - 首頁資料端點：busnews/busnews.php
   - 列表頁資料端點：busnews.php
   概略流程：
   1) DOM Ready → 同步標題 hash（span#newsNo）
   2) 若存在 #newsBodytop8 → 讀取首頁資料並渲染 Top8
   3) 若存在 #newsTbody → 讀取列表資料、分頁渲染、綁定按鈕
   ========================================================================== */

document.addEventListener("DOMContentLoaded", async () => { // 入口：DOM 已完成
  const newsNoEl = document.getElementById("newsNo"); // 標題編號容器（列表頁才會有）
  if (newsNoEl) { // 存在才處理
    const hashID = location.hash.replace("#", "").trim(); // 解析 hash（#2025002 → 2025002）
    newsNoEl.textContent = hashID ? ` ${hashID}` : " 全部公告"; // 標題顯示：有 hash 顯示編號，否則顯示全部公告
    newsNoEl.classList.add("news-no"); // 套用樣式 class（若 CSS 未定義則不影響）
  } // 標題編號結束

  async function loadNewsList(jsonPath) { // 共用：讀取公告陣列
    const res = await fetch(jsonPath, { cache: "no-store" }); // 向 PHP 端點取得 JSON（禁快取）
    if (!res.ok) throw new Error(`讀取公告資料失敗：${res.status}`); // HTTP 失敗即中斷
    const data = await res.json(); // 解析 虛擬JSON
    const list = data["公告資訊"]; // 取出公告陣列
    if (!Array.isArray(list)) throw new Error("JSON 結構錯誤：找不到「公告資訊」陣列"); // 結構防呆
    return list; // 回傳公告清單
  } // loadNewsList 結束

  const top8El = document.getElementById("newsBodytop8"); // 首頁 Top8 tbody（首頁才會有）
  if (top8El) { // 若為首頁則執行 Top8
    try { // 例外處理：載入公告
      const list = await loadNewsList("busnews/busnews.php"); // 讀取首頁公告資料端點
      const rows = list.slice(0, 8); // 只顯示前 8 筆
      top8El.innerHTML = ""; // 先清空
      for (const n of rows) { // 逐筆渲染
        const id = encodeURIComponent(n.newsID ?? ""); // newsID 做 URL 編碼
        const tr = document.createElement("tr"); // 建立列
        tr.innerHTML = `\n          <td><a href=\"busnews/busnewssingle/busnewssingle.html#${id}\">${n.newsID ?? ""}</a></td>\n          <td>${n.newsdate ?? ""}</td>\n          <td>${n.relat ?? ""}</td>\n          <td>${n.summary ?? ""}</td>\n        `; // 輸出一列公告（點編號進入單筆頁）
        top8El.appendChild(tr); // 插入 DOM
      } // for 結束
    } catch (err) { // 例外處理：載入失敗
      console.error("首頁公告 Top8 載入失敗：", err); // 印出錯誤供除錯
      top8El.innerHTML = `<tr><td colspan="4">公告資料載入失敗</td></tr>`; // UI 顯示錯誤列
    } // try/catch 結束
  } // 首頁 Top8 結束

  const tbody = document.getElementById("newsTbody"); // 列表頁 tbody（列表頁才會有）
  if (tbody) { // 若為列表頁則執行分頁
    const prevBtn = document.getElementById("prevBtn"); // 上一頁按鈕
    const nextBtn = document.getElementById("nextBtn"); // 下一頁按鈕
    const countEl = document.getElementById("newsCount"); // 筆數顯示區

    const PAGE_SIZE = 15; // 每頁筆數（固定 15）
    let page = 0; // 目前頁（0-based）
    let list = []; // 公告清單快取

    const render = () => { // 列表渲染：依 page 取子陣列
      const start = page * PAGE_SIZE; // 起始索引
      const end = start + PAGE_SIZE; // 結束索引（不含）
      const slice = list.slice(start, end); // 本頁資料
      const total = list.length; // 總筆數

      tbody.innerHTML = ""; // 清空舊資料
      for (const n of slice) { // 逐筆渲染
        const id = encodeURIComponent(n.newsID ?? ""); // newsID 做 URL 編碼
        const tr = document.createElement("tr"); // 建立列
        tr.innerHTML = `\n          <td><a class=\"news-id-link\" href=\"busnewssingle/busnewssingle.html#${id}\">${n.newsID ?? ""}</a></td>\n          <td>${n.newsdate ?? ""}</td>\n          <td>${n.relat ?? ""}</td>\n          <td class=\"td-summary\">${n.summary ?? ""}</td>\n        `; // 輸出一列公告（點編號進入單筆頁）
        tbody.appendChild(tr); // 插入 DOM
      } // for 結束

      if (countEl) countEl.textContent = `本頁顯示 15 筆資料，共顯示 ${total} 筆資料`; // 顯示筆數文案

      const maxPage = Math.max(0, Math.floor((total - 1) / PAGE_SIZE)); // 計算最大頁（0-based）
      if (prevBtn) prevBtn.disabled = total <= PAGE_SIZE || page <= 0; // 上一頁禁用條件
      if (nextBtn) nextBtn.disabled = total <= PAGE_SIZE || page >= maxPage; // 下一頁禁用條件
    }; // render 結束

    try { // 例外處理：載入公告列表
      list = await loadNewsList("busnews.php"); // 讀取列表頁公告資料端點
      render(); // 初次渲染

      prevBtn?.addEventListener("click", () => { // 綁定：上一頁
        if (page <= 0) return; // 防呆：已在第一頁
        page -= 1; // 頁碼往前
        render(); // 重畫
      }); // 上一頁事件結束

      nextBtn?.addEventListener("click", () => { // 綁定：下一頁
        const maxPage = Math.max(0, Math.floor((list.length - 1) / PAGE_SIZE)); // 重新計算最大頁
        if (page >= maxPage) return; // 防呆：已在最後一頁
        page += 1; // 頁碼往後
        render(); // 重畫
      }); // 下一頁事件結束
    } catch (err) { // 例外處理：載入失敗
      console.error("公告列表載入失敗：", err); // 印出錯誤供除錯
      tbody.innerHTML = `<tr><td colspan="4">公告資料載入失敗</td></tr>`; // UI 顯示錯誤列
      if (countEl) countEl.textContent = "公告資料載入失敗"; // UI 顯示錯誤文案
      if (prevBtn) prevBtn.disabled = true; // 禁用上一頁
      if (nextBtn) nextBtn.disabled = true; // 禁用下一頁
    } // try/catch 結束
  } // 列表頁結束
}); // DOMContentLoaded 結束