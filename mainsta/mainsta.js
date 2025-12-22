// =========================
// mainsta.js（場站據點）
// 需求：
// 1) 初始全顯示
// 2) 先選縣市，再解鎖行政區
// 3) 選完才篩選站點
// 4) 桃園市平鎮區 -> 顯示「平鎮區」(不會變平鎮)
// 5) JSON key: 場站資訊
// =========================

// ✅ 全域函式：Console 也叫得到
function parseAddress(addr = "") {
  // 縣市
  const cityMatch = addr.match(/^(.+?[市縣])/);
  const city = cityMatch ? cityMatch[1] : "";

  // 扣掉縣市後剩下
  const rest = city ? addr.slice(city.length) : addr;

  // 行政區：先抓到 區/鄉/鎮/市
  // 但如果是「鎮區」（例如 平鎮區），把後面那個「區」一起吃進來
  const m = rest.match(/^(.+?(?:區|鄉|市|鎮))(區)?/);

  const area = m ? (m[1] + (m[2] || "")) : "";

  return { city, area };
}


document.addEventListener("DOMContentLoaded", async () => {
  console.log("[mainsta] loaded ✅");

  const citySelect = document.getElementById("citySelect");
  const areaSelect = document.getElementById("areaSelect");
  const staList    = document.getElementById("staList");

  if (!citySelect || !areaSelect || !staList) {
    console.warn("[mainsta] elements missing ❌", { citySelect, areaSelect, staList });
    return;
  }

  async function loadStations() {
    const res = await fetch("mainsta.json", { cache: "no-store" });
    if (!res.ok) throw new Error("讀取 mainsta.json 失敗：" + res.status);

    const data = await res.json();
    const list = data["場站資訊"];
    if (!Array.isArray(list)) throw new Error("結構錯誤：找不到「場站資訊」陣列");

    return list;
  }

  function render(list) {
    staList.innerHTML = "";

    if (!list.length) {
      staList.innerHTML = `<div style="color:red;font-weight:900;text-align:center;">查無站點</div>`;
      return;
    }

    for (const x of list) {
      const card = document.createElement("section");
      card.className = "sta-card";
      card.innerHTML = `
        <iframe src="${x.iframeurl || ""}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>
        <div class="sta-text">
          <div class="sta-name">${(x.mainstaID ?? "")}${(x.mainstaname ?? "")}</div>
          <div class="sta-info">
            ${(x.mainstaaddress ?? "")}<br>
            TEL:${(x.mainstatel ?? "")}
          </div>
        </div>
      `;
      staList.appendChild(card);
    }
  }

  function buildCityOptions(all) {
    const cities = [...new Set(all.map(x => x.__city))].filter(Boolean);

    citySelect.innerHTML =
      `<option value="">全部縣市</option>` +
      cities.map(c => `<option value="${c}">${c}</option>`).join("");
  }

  function buildAreaOptions(all, city) {
    const areas = [...new Set(
      all.filter(x => x.__city === city).map(x => x.__area)
    )].filter(Boolean);

    areaSelect.innerHTML =
      `<option value="">全部行政區</option>` +
      areas.map(a => `<option value="${a}">${a}</option>`).join("");

    areaSelect.disabled = false;
  }

  function applyFilter(all) {
    const city = citySelect.value;
    const area = areaSelect.value;

    let result = all;

    if (city) result = result.filter(x => x.__city === city);
    if (area) result = result.filter(x => x.__area === area);

    render(result);
  }

  try {
    let all = await loadStations();

    // ✅ 一次解析後存起來（後面不用再 parse）
    all = all.map(x => {
      const { city, area } = parseAddress(x.mainstaaddress || "");
      return { ...x, __city: city, __area: area };
    });

    // Debug：看解析結果（你就能確認平鎮區）
    // console.log(all.map(x => [x.mainstaID, x.__city, x.__area, x.mainstaaddress]));

    // 初始：全顯示
    render(all);

    // 初始：縣市選單
    buildCityOptions(all);

    // 初始：行政區鎖住
    areaSelect.disabled = true;
    areaSelect.innerHTML = `<option value="">請先選縣市</option>`;

    // 事件：選縣市
    citySelect.addEventListener("change", () => {
      const city = citySelect.value;

      // 重置行政區
      areaSelect.value = "";

      if (!city) {
        areaSelect.disabled = true;
        areaSelect.innerHTML = `<option value="">請先選縣市</option>`;
        render(all); // 回到全顯示
        return;
      }

      buildAreaOptions(all, city);
      applyFilter(all);
    });

    // 事件：選行政區
    areaSelect.addEventListener("change", () => {
      applyFilter(all);
    });

  } catch (err) {
    console.error(err);
    staList.innerHTML = `<div style="color:red;font-weight:900;text-align:center;">${err.message}</div>`;
  }
});