document.addEventListener("DOMContentLoaded", async () => {

  // 標題編號：抓網址 #xxxx，塞到 <span id="newsNo">，並套用顏色
const newsNoEl = document.getElementById("newsNo");
if (newsNoEl) {
  const hashID = location.hash.replace("#", "").trim();

  // 只要有 #2025002 這種 hash 才顯示
  if (hashID) {
    newsNoEl.textContent = " " + hashID;   // 前面補空格比較好看
    newsNoEl.classList.add("newsNo");      // ✅ 套用 CSS
  } else {
    // 沒帶 hash 就顯示「全部路線」也可以，或留空
    newsNoEl.textContent = " 全部公告";
    newsNoEl.classList.add("newsNo");
  }
}
  
  // 讀 JSON：統一只認「公告資訊」陣列
  async function loadNewsList(jsonPath) {
    const res = await fetch(jsonPath, { cache: "no-store" });
    if (!res.ok) throw new Error("讀取 JSON 失敗：" + res.status);

    const data = await res.json();
    const list = data["公告資訊"];
    if (!Array.isArray(list)) throw new Error("JSON 結構錯誤：找不到「公告資訊」陣列");

    return list;
  }

  // =========================================================
  // A) 首頁 Top8：#newsBodytop8
  // 目標頁：busnews/busnewssingle/busnewssingle.html#newsID
  // JSON 路徑：busnews/busnews.json
  // =========================================================
  const top8El = document.getElementById("newsBodytop8");
  if (top8El) {
    try {
      const list = await loadNewsList("busnews/busnews.json");
      const rows = list.slice(0, 8);

      top8El.innerHTML = "";
      for (const n of rows) {
        const id = encodeURIComponent(n.newsID ?? "");
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td>
            <a class="news-id-link"
               href="busnews/busnewssingle/busnewssingle.html#${id}">
              ${n.newsID ?? ""}
            </a>
          </td>
          <td>${n.newsdate ?? ""}</td>
          <td>${n.relat ?? ""}</td>
          <td class="td-summary">${n.summary ?? ""}</td>
        `;
        top8El.appendChild(tr);
      }
    } catch (err) {
      console.error("首頁公告載入失敗：", err);
      top8El.innerHTML = `<tr><td colspan="4">公告資料載入失敗</td></tr>`;
    }
  }

  // =========================================================
  // B) 列表頁：#newsTbody（15 筆/頁）
  // 目標頁：busnewssingle/busnewssingle.html#newsID
  // JSON 路徑：busnews.json（同資料夾）
  // =========================================================
  const tbody = document.getElementById("newsTbody");
  if (tbody) {
    const countEl = document.getElementById("newsCount");
    const prevBtn = document.getElementById("prevBtn");
    const nextBtn = document.getElementById("nextBtn");

    const PAGE_SIZE = 15;
    let page = 0;
    let list = [];

    function render() {
      const total = list.length;
      const start = page * PAGE_SIZE;
      const end = Math.min(start + PAGE_SIZE, total);
      const pageItems = list.slice(start, end);

      tbody.innerHTML = "";
      for (const n of pageItems) {
        const id = encodeURIComponent(n.newsID ?? "");
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td><a class="news-id-link" href="busnewssingle/busnewssingle.html#${id}">${n.newsID ?? ""}</a></td>
          <td>${n.newsdate ?? ""}</td>
          <td>${n.relat ?? ""}</td>
          <td class="td-summary">${n.summary ?? ""}</td>
        `;
        tbody.appendChild(tr);
      }

      if (countEl) {
        countEl.textContent = `本頁顯示 15 筆資料，共顯示 ${total} 筆資料`;
      }

      const maxPage = Math.max(0, Math.floor((total - 1) / PAGE_SIZE));
      if (prevBtn) prevBtn.disabled = (total <= PAGE_SIZE || page <= 0);
      if (nextBtn) nextBtn.disabled = (total <= PAGE_SIZE || page >= maxPage);
    }

    try {
      list = await loadNewsList("busnews.json");
      render();

      prevBtn?.addEventListener("click", () => {
        if (page > 0) {
          page--;
          render();
        }
      });

      nextBtn?.addEventListener("click", () => {
        const maxPage = Math.floor((list.length - 1) / PAGE_SIZE);
        if (page < maxPage) {
          page++;
          render();
        }
      });

    } catch (err) {
      console.error("公告列表載入失敗：", err);
      tbody.innerHTML = `<tr><td colspan="4">公告資料載入失敗</td></tr>`;
      if (countEl) countEl.textContent = "公告資料載入失敗";
      if (prevBtn) prevBtn.disabled = true;
      if (nextBtn) nextBtn.disabled = true;
    }
  }
});