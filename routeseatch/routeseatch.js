document.addEventListener("DOMContentLoaded", async () => {
  console.log("[routeseatch] loaded ✅");

  const params = new URLSearchParams(location.search);
  const area  = (params.get("area")  || "").trim();   // TY / NTP / HWAS
  const style = (params.get("style") || "").trim();   // city / highway

  // subtitle（塞在 <span class="page-subtitle">）
  const subtitleEl = document.querySelector(".page-subtitle");
  const subtitleMap = {
    "NTP_city": "新北市區公車",
    "TY_city": "桃園市區公車",
    "HWAS_highway": "國道客運",
  };
  if (subtitleEl) {
    subtitleEl.textContent = subtitleMap[`${area}_${style}`] || "全部路線";
  }

  // 抓 1~9 slot
  const slots = {};
  for (let i = 1; i <= 9; i++) {
    slots[String(i)] = document.getElementById(`routeSlot${i}`);
  }

  // ✅（可選）找一個地方顯示「查無路線」訊息：沒有就跳過
  const boardEl = document.querySelector(".route-board");

  async function loadRouteDataset() {
    const res = await fetch("routeseatch.json", { cache: "no-store" });
    if (!res.ok) throw new Error("讀取 routeseatch.json 失敗：" + res.status);

    const data = await res.json();
    const list = data["路線資料集"];
    if (!Array.isArray(list)) throw new Error("結構錯誤：找不到「路線資料集」陣列");
    return list;
  }

  function clearSlots() {
    Object.values(slots).forEach(s => { if (s) s.innerHTML = ""; });
    // 清掉舊的「查無」訊息
    const old = document.getElementById("noRouteMsg");
    if (old) old.remove();
  }

  // 把 routeID 分到 1~9（容錯：不是數字就丟 9）
  function pickSlotKey(routeID) {
    const ch = String(routeID || "").trim().charAt(0);
    return /^[1-9]$/.test(ch) ? ch : "9";
  }

  try {
    let list = await loadRouteDataset();

    // ✅ 先篩選再分類（你要的重點）
    if (area)  list = list.filter(r => String(r.routearea || "").trim() === area);
    if (style) list = list.filter(r => String(r.routestyle || "").trim() === style);

    // ✅ 排序（同一格按鈕會更整齊，避免跳來跳去）
    list.sort((a, b) => String(a.routeID).localeCompare(String(b.routeID), "zh-Hant"));

    clearSlots();

    if (!list.length && boardEl) {
      const msg = document.createElement("div");
      msg.id = "noRouteMsg";
      msg.textContent = "查無符合條件的路線";
      msg.style.cssText = "text-align:center;font-weight:900;color:red;padding:18px 0;";
      boardEl.appendChild(msg);
      return;
    }

    list.forEach(r => {
      const routeID = String(r.routeID ?? "").trim();
      if (!routeID) return;

      const slotKey = pickSlotKey(routeID);
      const slot = slots[slotKey];
      if (!slot) return;

      const btn = document.createElement("button");
      btn.className = "route-btn";
      btn.type = "button";
      btn.textContent = routeID;
      btn.setAttribute("aria-label", `查看路線 ${routeID}`);

      btn.addEventListener("click", () => {
        // ✅ 進單一路線頁（固定放在 routeseatch/route/route.html）
        location.href = `route/route.html?route=${encodeURIComponent(routeID)}&area=${encodeURIComponent(area)}&style=${encodeURIComponent(style)}`;
      });

      slot.appendChild(btn);
    });

  } catch (err) {
    console.error("[routeseatch] error ❌", err);
  }
});