/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] busnews.js | 公告：首頁 Top8 + 公告列表頁（分頁） */ // 模組註解-資訊
/* 功能A：#newsBodytop8（首頁 Top8）→ busnewssingle.html#newsID */ // 模組註解-A
/* 功能B：#newsTbody（列表頁 15/頁）→ busnewssingle.html#newsID */ // 模組註解-B
/* ========================================================================== */ // 模組註解-框線
document.addEventListener("DOMContentLoaded", async () => { // 入口：DOM 完成
  // 標題編號：抓網址 #xxxx，塞到 <span id="newsNo">，並套用顏色 // 註解：功能說明
  const newsNoEl = document.getElementById("newsNo"); // 取得標題編號 span
  if (newsNoEl) { // 若存在才處理
    const hashID = location.hash.replace("#", "").trim(); // 解析 hash
    // 只要有 #2025002 這種 hash 才顯示 // 註解：顯示規則
    if (hashID) { // 有 hash
      newsNoEl.textContent = " " + hashID; // 顯示：補空格
      newsNoEl.classList.add("newsNo"); // 套 CSS class
    } else { // 沒 hash
      // 沒帶 hash 就顯示「全部路線」也可以，或留空 // 註解：預設文案
      newsNoEl.textContent = " 全部公告"; // 顯示預設
      newsNoEl.classList.add("newsNo"); // 套 CSS class
    } // hash 判斷結束
  } // newsNoEl 判斷結束
  // 讀 JSON：統一只認「公告資訊」陣列 // 註解：資料來源規格
  async function loadNewsList(jsonPath) { // 共用：載入公告陣列
    const res = await fetch(jsonPath, { cache: "no-store" }); // fetch（禁快取）
    if (!res.ok) throw new Error("讀取 JSON 失敗：" + res.status); // HTTP 檢查
    const data = await res.json(); // 轉 JSON
    const list = data["公告資訊"]; // 取陣列：公告資訊
    if (!Array.isArray(list)) throw new Error("JSON 結構錯誤：找不到「公告資訊」陣列"); // 結構檢查
    return list; // 回傳列表
  } // loadNewsList 結束
  // ========================================================= // 分隔線
  // A) 首頁 Top8：#newsBodytop8 // 區塊A：目標
  // 目標頁：busnews/busnewssingle/busnewssingle.html#newsID // 區塊A：跳轉
  // JSON 路徑：busnews/busnews.json // 區塊A：資料
  // ========================================================= // 分隔線
  const top8El = document.getElementById("newsBodytop8"); // 首頁 Top8 tbody
  if (top8El) { // 若在首頁才執行
    try { // try：載入
      const list = await loadNewsList("busnews/busnews.json"); // 讀首頁用 JSON
      const rows = list.slice(0, 8); // 取前 8 筆
      top8El.innerHTML = ""; // 清空
      for (const n of rows) { // 逐筆渲染
        const id = encodeURIComponent(n.newsID ?? ""); // 編碼 newsID
        const tr = document.createElement("tr"); // 建 row
        tr.innerHTML = ` // 模板：一列公告
          <td> 
            <a class="news-id-link"
               href="busnews/busnewssingle/busnewssingle.html#${id}">
              ${n.newsID ?? ""}
            </a>
          </td>
          <td>${n.newsdate ?? ""}</td>
          <td>${n.relat ?? ""}</td>
          <td class="td-summary">${n.summary ?? ""}</td>
        `; // 模板結束
        top8El.appendChild(tr); // 插入 DOM
      } // for 結束
    } catch (err) { // catch：失敗
      console.error("首頁公告載入失敗：", err); // 印錯誤
      top8El.innerHTML = `<tr><td colspan="4">公告資料載入失敗</td></tr>`; // 顯示錯誤列
    } // try/catch 結束
  } // top8El 判斷結束
  // ========================================================= // 分隔線
  // B) 列表頁：#newsTbody（15 筆/頁） // 區塊B：目標
  // 目標頁：busnewssingle/busnewssingle.html#newsID // 區塊B：跳轉
  // JSON 路徑：busnews.json（同資料夾） // 區塊B：資料
  // ========================================================= // 分隔線
  const tbody = document.getElementById("newsTbody"); // 列表頁 tbody
  if (tbody) { // 若在列表頁才執行
    const countEl = document.getElementById("newsCount"); // 顯示筆數
    const prevBtn = document.getElementById("prevBtn"); // 上一頁
    const nextBtn = document.getElementById("nextBtn"); // 下一頁
    const PAGE_SIZE = 15; // 每頁筆數
    let page = 0; // 目前頁碼（0-based）
    let list = []; // 全部資料
    function render() { // 渲染一頁
      const total = list.length; // 總筆數
      const start = page * PAGE_SIZE; // 起始索引
      const end = Math.min(start + PAGE_SIZE, total); // 結束索引
      const pageItems = list.slice(start, end); // 當頁資料
      tbody.innerHTML = ""; // 清空
      for (const n of pageItems) { // 逐筆渲染
        const id = encodeURIComponent(n.newsID ?? ""); // 編碼 id
        const tr = document.createElement("tr"); // 建 row
        tr.innerHTML = ` // 模板：公告列
          <td><a class="news-id-link" href="busnewssingle/busnewssingle.html#${id}">${n.newsID ?? ""}</a></td>
          <td>${n.newsdate ?? ""}</td>
          <td>${n.relat ?? ""}</td>
          <td class="td-summary">${n.summary ?? ""}</td>
        `; // 模板結束
        tbody.appendChild(tr); // 插入 DOM
      } // for 結束
      if (countEl) { // 若有筆數欄
        countEl.textContent = `本頁顯示 15 筆資料，共顯示 ${total} 筆資料`; // 顯示筆數
      } // countEl 結束
      const maxPage = Math.max(0, Math.floor((total - 1) / PAGE_SIZE)); // 最大頁碼
      if (prevBtn) prevBtn.disabled = (total <= PAGE_SIZE || page <= 0); // 上一頁禁用條件
      if (nextBtn) nextBtn.disabled = (total <= PAGE_SIZE || page >= maxPage); // 下一頁禁用條件
    } // render 結束
    try { // try：載入
      list = await loadNewsList("busnews.json"); // 讀列表頁 JSON
      render(); // 初次渲染
      prevBtn?.addEventListener("click", () => { // 上一頁事件
        if (page > 0) { // 可往前
          page--; // 頁碼-1
          render(); // 重畫
        } // if 結束
      }); // 事件結束
      nextBtn?.addEventListener("click", () => { // 下一頁事件
        const maxPage = Math.floor((list.length - 1) / PAGE_SIZE); // 重新算最大頁
        if (page < maxPage) { // 可往後
          page++; // 頁碼+1
          render(); // 重畫
        } // if 結束
      }); // 事件結束
    } catch (err) { // catch：失敗
      console.error("公告列表載入失敗：", err); // 印錯誤
      tbody.innerHTML = `<tr><td colspan="4">公告資料載入失敗</td></tr>`; // 顯示錯誤列
      if (countEl) countEl.textContent = "公告資料載入失敗"; // 顯示錯誤文案
      if (prevBtn) prevBtn.disabled = true; // 禁用上一頁
      if (nextBtn) nextBtn.disabled = true; // 禁用下一頁
    } // try/catch 結束
  } // tbody 判斷結束
}); // DOMContentLoaded 結束