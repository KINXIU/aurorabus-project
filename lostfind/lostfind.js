document.addEventListener("DOMContentLoaded", async () => {

  async function loadLostList(jsonPath) {
    const res = await fetch(jsonPath, { cache: "no-store" });
    if (!res.ok) throw new Error("讀取 lostfind.json 失敗：" + res.status);

    const data = await res.json();
    const list = data["失物招領"];
    if (!Array.isArray(list)) throw new Error("結構錯誤：找不到「失物招領」陣列");
    return list;
  }

  const tbody   = document.getElementById("lostTbody");
  if (!tbody) return;

  const countEl = document.getElementById("lostCount");
  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");

  if (!prevBtn || !nextBtn) {
    console.error("找不到 prevBtn/nextBtn，請確認 HTML id 是否正確", { prevBtn, nextBtn });
    return;
  }

  const PAGE_SIZE = 15;
  let page = 0;
  let list = [];

  function setDisabled(btn, disabled) {
    btn.disabled = disabled; // ✅ 真禁用
    btn.toggleAttribute("disabled", disabled); // ✅ 再保險一次
    btn.style.pointerEvents = disabled ? "none" : "auto"; // ✅ 就算你 CSS 搞怪也點不到
    btn.style.opacity = disabled ? "0.4" : "1";
    btn.style.cursor = disabled ? "not-allowed" : "pointer";
  }

  function updateButtons() {
    const total = list.length;

    if (total <= PAGE_SIZE) {
      setDisabled(prevBtn, true);
      setDisabled(nextBtn, true);
      return;
    }

    const maxPage = Math.floor((total - 1) / PAGE_SIZE);
    setDisabled(prevBtn, page === 0);
    setDisabled(nextBtn, page === maxPage);
  }

  function render() {
    const total = list.length;
    const start = page * PAGE_SIZE;
    const end   = Math.min(start + PAGE_SIZE, total);
    const rows  = list.slice(start, end);

    tbody.innerHTML = "";

    for (const x of rows) {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${x.lostfindID ?? ""}</td>
        <td>${x.lostfinddate ?? ""}</td>
        <td>${x.finditems ?? ""}</td>
        <td class="td-summary">${x.itemsstyle ?? ""}</td>
        <td>${x.mainstaID ?? ""}</td>
      `;
      tbody.appendChild(tr);
    }

    if (countEl) {
      countEl.textContent = `本頁顯示 15 筆資料，共顯示 ${total} 筆資料`;
    }

    updateButtons();

    // ✅ 立刻印出狀態，讓你一眼看出「到底有沒有真的禁用」
    console.log("[lostfind]", { total, page, prevDisabled: prevBtn.disabled, nextDisabled: nextBtn.disabled });
  }

  try {
    list = await loadLostList("lostfind.json");
    render();

    prevBtn.addEventListener("click", () => {
      if (prevBtn.disabled) return; // ✅ 就算你點到也不動
      if (page > 0) {
        page--;
        render();
      }
    });

    nextBtn.addEventListener("click", () => {
      if (nextBtn.disabled) return; // ✅ 就算你點到也不動
      const maxPage = Math.floor((list.length - 1) / PAGE_SIZE);
      if (page < maxPage) {
        page++;
        render();
      }
    });

  } catch (err) {
    console.error("失物招領載入失敗：", err);
    tbody.innerHTML = `<tr><td colspan="5">失物招領資料載入失敗</td></tr>`;
    if (countEl) countEl.textContent = err.message;
    setDisabled(prevBtn, true);
    setDisabled(nextBtn, true);
  }
});