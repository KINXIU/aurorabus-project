/* ========================================================================== 
   [A 模組資訊] busnews.js | 公告資訊：首頁 Top8 + 公告列表頁（分頁+篩選）
   流程：
   - 首頁：渲染公告 Top8（tbody#newsBodytop8）
   - 列表頁：讀取資料 → 篩選（日期精確/相關包含/摘要包含）→ 分頁渲染
   ========================================================================== */

document.addEventListener("DOMContentLoaded", async () => { 
  const newsNoEl = document.getElementById("newsNo"); 
  if (newsNoEl) { 
    const hashID = location.hash.replace("#", "").trim(); 
    newsNoEl.textContent = hashID ? ` ${hashID}` : " 全部公告"; 
    newsNoEl.classList.add("news-no"); 
  } 

  async function loadNewsList(jsonPath) { 
    const res = await fetch(jsonPath, { cache: "no-store" }); 
    if (!res.ok) throw new Error(`讀取公告資料失敗：${res.status}`); 
    const data = await res.json(); 
    const payload = data?.data || data;
    const list = payload["公告資訊"]; 
    if (!Array.isArray(list)) throw new Error("JSON 結構錯誤：找不到「公告資訊」陣列"); 
    return list; 
  } 

  // ==========================================
  // [B] 首頁 Top8 邏輯
  // ==========================================
  const top8El = document.getElementById("newsBodytop8"); 
  if (top8El) { 
    try { 
      const list = await loadNewsList("busnews/busnews.php"); 
      const rows = list.slice(0, 8); 
      top8El.innerHTML = ""; 
      for (const n of rows) { 
        const id = encodeURIComponent(n.newsID ?? ""); 
        const dateDisplay = (n.newsdate ?? "").replace(/-/g, "/");
        const tr = document.createElement("tr"); 
        tr.innerHTML = `
          <td><a href="busnews/busnewssingle/busnewssingle.html#${id}">${n.newsID ?? ""}</a></td>
          <td>${dateDisplay}</td>
          <td>${n.relat ?? ""}</td>
          <td>${n.summary ?? ""}</td>
        `; 
        top8El.appendChild(tr); 
      } 
    } catch (err) { 
      console.error("首頁公告 Top8 載入失敗：", err); 
      top8El.innerHTML = `<tr><td colspan="4">公告資料載入失敗</td></tr>`; 
    } 
  }

  // ==========================================
  // [C] 列表頁 篩選與分頁邏輯
  // ==========================================
  const tbody = document.getElementById("newsTbody"); 
  if (tbody) { 
    const countEl      = document.getElementById("newsCount"); 
    const prevBtn      = document.getElementById("prevBtn"); 
    const nextBtn      = document.getElementById("nextBtn"); 
    const inDate       = document.getElementById("filterDate"); 
    const inRoute      = document.getElementById("filterRoute"); 
    const inSummary    = document.getElementById("filterSummary"); 
    const searchBtn    = document.getElementById("filterSearchBtn"); 
    const resetBtn     = document.getElementById("filterResetBtn"); 

    const PAGE_SIZE = 15; 
    let page = 0; 
    let list = []; 
    let filtered = []; 

    function setDisabled(btn, disabled) {
      if (!btn) return;
      btn.disabled = disabled;
      btn.style.pointerEvents = disabled ? "none" : "auto";
      btn.style.opacity       = disabled ? "0.4"  : "1";
      btn.style.cursor        = disabled ? "not-allowed" : "pointer";
    }

    function updateButtons() {
      const total = filtered.length;
      if (total <= PAGE_SIZE) {
        setDisabled(prevBtn, true);
        setDisabled(nextBtn, true);
        return;
      }
      const maxPage = Math.floor((total - 1) / PAGE_SIZE);
      setDisabled(prevBtn, page === 0);
      setDisabled(nextBtn, page === maxPage);
    }

    const render = () => { 
      const total = filtered.length; 
      const start = page * PAGE_SIZE; 
      const end   = Math.min(start + PAGE_SIZE, total); 
      const slice = filtered.slice(start, end); 

      tbody.innerHTML = ""; 

      if (total === 0) { 
        tbody.innerHTML = `<tr><td colspan="4" class="news-empty">查無紀錄</td></tr>`;
        if (countEl) countEl.textContent = "第 1 頁，共 1 頁，本頁顯示 15 筆資料，共 0 筆資料符合查詢條件";
        setDisabled(prevBtn, true);
        setDisabled(nextBtn, true);
        return; 
      }

      for (const n of slice) { 
        const id = encodeURIComponent(n.newsID ?? ""); 
        const dateDisplay = (n.newsdate ?? "").replace(/-/g, "/"); // 日期斜線轉換
        const tr = document.createElement("tr"); 
        tr.innerHTML = `
          <td><a class="news-id-link" href="busnewssingle/busnewssingle.html#${id}">${n.newsID ?? ""}</a></td>
          <td>${dateDisplay}</td>
          <td>${n.relat ?? ""}</td>
          <td class="td-summary">${n.summary ?? ""}</td>
        `; 
        tbody.appendChild(tr); 
      } 

      if (countEl) {
        const totalPages = Math.ceil(total / PAGE_SIZE);
        const currentPage = page + 1;
        countEl.textContent = `第 ${currentPage} 頁，共 ${totalPages} 頁，本頁顯示 15 筆資料，共 ${total} 筆資料符合查詢條件`;
      }

      updateButtons();
    }; 

    function applyFilter() {
      const vDate    = inDate    ? inDate.value.trim()  : "";
      const vRoute   = inRoute   ? inRoute.value.trim() : "";
      const vSummary = inSummary ? inSummary.value.trim() : "";

      filtered = list.filter(x => {
        if (vDate && (x.newsdate ?? "") !== vDate) return false; 
        if (vRoute && !(x.relat ?? "").toLowerCase().includes(vRoute.toLowerCase())) return false; 
        if (vSummary && !(x.summary ?? "").toLowerCase().includes(vSummary.toLowerCase())) return false; 
        return true;
      });

      page = 0;
      render();
    }

    function resetFilter() {
      if (inDate) {
        inDate.value = "";
        inDate.removeAttribute("data-has-value");
      }
      if (inRoute)   inRoute.value = "";
      if (inSummary) inSummary.value = "";
      filtered = list;
      page = 0;
      render();
    }

    try { 
      list = await loadNewsList("busnews.php"); 
      filtered = list;

      if (inDate) {
        inDate.value = "";
        inDate.removeAttribute("data-has-value");
        inDate.addEventListener("change", () => {
          if (inDate.value) inDate.setAttribute("data-has-value", "true");
          else inDate.removeAttribute("data-has-value");
          applyFilter();
        });
      }

      if (searchBtn) searchBtn.addEventListener("click", applyFilter);
      if (resetBtn)  resetBtn.addEventListener("click", resetFilter);

      render(); 

      prevBtn?.addEventListener("click", () => { 
        if (prevBtn.disabled) return; 
        if (page > 0) { page--; render(); } 
      }); 

      nextBtn?.addEventListener("click", () => { 
        if (nextBtn.disabled) return; 
        const maxPage = Math.floor((filtered.length - 1) / PAGE_SIZE); 
        if (page < maxPage) { page++; render(); } 
      }); 
    } catch (err) { 
      console.error("公告列表載入失敗：", err); 
      tbody.innerHTML = `<tr><td colspan="4" class="news-empty">公告資料載入失敗</td></tr>`; 
      if (countEl) countEl.textContent = "公告資料載入失敗"; 
      setDisabled(prevBtn, true); 
      setDisabled(nextBtn, true); 
    } 
  } 
});