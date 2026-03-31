"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const tabButtons = document.querySelectorAll("[data-type]");
  const tbody = document.getElementById("abnTbody");
  const countEl = document.getElementById("abnCount");
  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");

  const PAGE_SIZE = 15;

  let allList = [];
  let currentType = "運輸規範";
  let currentPage = 0;

  async function loadData() {
    const res = await fetch("ABN.php", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`讀取客運須知資料失敗：${res.status}`);
    }

    const json = await res.json();
    const payload = json?.data || json;

    if (!Array.isArray(payload?.["客運須知附件"])) {
      throw new Error("JSON 結構錯誤：找不到「客運須知附件」陣列");
    }

    return payload["客運須知附件"];
  }

  function getFilteredList() {
    return allList.filter(item => String(item.type || "").trim() === currentType);
  }

  function updatePager(total) {
    const maxPage = Math.max(0, Math.floor((total - 1) / PAGE_SIZE));

    if (prevBtn) prevBtn.disabled = currentPage <= 0;
    if (nextBtn) nextBtn.disabled = currentPage >= maxPage;
  }

  function render() {
    if (!tbody) return;

    const filtered = getFilteredList();
    const total = filtered.length;
    const start = currentPage * PAGE_SIZE;
    const end = start + PAGE_SIZE;
    const slice = filtered.slice(start, end);

    tbody.innerHTML = "";

    if (slice.length === 0) {
      tbody.innerHTML = `<tr><td colspan="2">目前無資料</td></tr>`;
    } else {
      for (const item of slice) {
        const tr = document.createElement("tr");

        const rawPath = String(item.data || "").trim();
        const fileName = String(item.dataname || "下載檔案").trim();
        const fileUrl = rawPath ? rawPath : "#";

        tr.innerHTML = `
          <td>${item["日期"] ?? ""}</td>
          <td>
            <a class="abn-file-link" href="${encodeURI(fileUrl)}" download="${fileName}">
              ${fileName}
            </a>
          </td>
        `;

        tbody.appendChild(tr);
      }
    }

    if (countEl) {
      const shown = slice.length;
      countEl.textContent = `本頁顯示 15 筆資料，共顯示 ${total} 筆資料`;
    }

    updatePager(total);
  }

  function setActiveType(type) {
    currentType = type;
    currentPage = 0;

    tabButtons.forEach(btn => {
      const isActive = btn.dataset.type === type;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });

    render();
  }

  try {
    allList = await loadData();
    setActiveType(currentType);

    tabButtons.forEach(btn => {
      btn.addEventListener("click", () => {
        const type = btn.dataset.type || "";
        setActiveType(type);
      });
    });

    prevBtn?.addEventListener("click", () => {
      if (currentPage <= 0) return;
      currentPage -= 1;
      render();
    });

    nextBtn?.addEventListener("click", () => {
      const total = getFilteredList().length;
      const maxPage = Math.max(0, Math.floor((total - 1) / PAGE_SIZE));
      if (currentPage >= maxPage) return;
      currentPage += 1;
      render();
    });
  } catch (err) {
    console.error("客運須知載入失敗：", err);

    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="2">客運須知資料載入失敗</td></tr>`;
    }

    if (countEl) {
      countEl.textContent = "客運須知資料載入失敗";
    }

    if (prevBtn) prevBtn.disabled = true;
    if (nextBtn) nextBtn.disabled = true;
  }
});