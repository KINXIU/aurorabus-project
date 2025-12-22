/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] routeseatch.js | 路線查詢：依 area/style 篩選 → 分到 routeSlot1~9 */ // 模組註解-資訊
/* 參數：?area=TY|NTP|HWAS & style=city|highway；資料：routeseatch.json key「路線資料集」 */ // 模組註解-資料
/* ========================================================================== */ // 模組註解-框線
document.addEventListener("DOMContentLoaded", async () => { // 入口：DOM 完成
  console.log("[routeseatch] loaded ✅"); // debug
  const params = new URLSearchParams(location.search); // 解析 query
  const area = (params.get("area") || "").trim(); // 取 area
  const style = (params.get("style") || "").trim(); // 取 style
  const subtitleEl = document.querySelector(".page-subtitle"); // 副標題
  const subtitleMap = { // 副標題對照表
    "NTP_city": "新北市區公車", // NTP city
    "TY_city": "桃園市區公車", // TY city
    "HWAS_highway": "國道客運", // HWAS highway
  }; // map 結束
  if (subtitleEl) { // 有副標題才塞
    subtitleEl.textContent = subtitleMap[`${area}_${style}`] || "全部路線"; // 顯示對應字
  } // subtitle 結束
  const slots = {}; // slot 容器字典
  for (let i = 1; i <= 9; i++) { // 1~9
    slots[String(i)] = document.getElementById(`routeSlot${i}`); // 取 slot 元素
  } // for 結束
  const boardEl = document.querySelector(".route-board"); // 容器：顯示查無訊息用
  async function loadRouteDataset() { // 載入路線資料集
    const res = await fetch("routeseatch.json", { cache: "no-store" }); // fetch（禁快取）
    if (!res.ok) throw new Error("讀取 routeseatch.json 失敗：" + res.status); // HTTP 檢查
    const data = await res.json(); // 轉 JSON
    const list = data["路線資料集"]; // 取陣列
    if (!Array.isArray(list)) throw new Error("結構錯誤：找不到「路線資料集」陣列"); // 結構檢查
    return list; // 回傳
  } // loadRouteDataset 結束
  function clearSlots() { // 清空 slot
    Object.values(slots).forEach(s => { if (s) s.innerHTML = ""; }); // 清空所有 slot
    const old = document.getElementById("noRouteMsg"); // 找舊提示
    if (old) old.remove(); // 移除舊提示
  } // clearSlots 結束
  function pickSlotKey(routeID) { // 分配 slot（看第一碼）
    const ch = String(routeID || "").trim().charAt(0); // 取第一字元
    return /^[1-9]$/.test(ch) ? ch : "9"; // 非 1~9 丟 9
  } // pickSlotKey 結束
  try { // try：載入
    let list = await loadRouteDataset(); // 讀資料
    if (area) list = list.filter(r => String(r.routearea || "").trim() === area); // 篩 area
    if (style) list = list.filter(r => String(r.routestyle || "").trim() === style); // 篩 style
    list.sort((a, b) => String(a.routeID).localeCompare(String(b.routeID), "zh-Hant")); // 排序
    clearSlots(); // 清空 UI
    if (!list.length && boardEl) { // 無路線
      const msg = document.createElement("div"); // 建提示
      msg.id = "noRouteMsg"; // 設 id
      msg.textContent = "查無符合條件的路線"; // 文案
      msg.style.cssText = "text-align:center;font-weight:900;color:red;padding:18px 0;"; // style
      boardEl.appendChild(msg); // 插入
      return; // 結束
    } // if 結束
    list.forEach(r => { // 逐路線渲染
      const routeID = String(r.routeID ?? "").trim(); // 取 routeID
      if (!routeID) return; // 空值跳過
      const slotKey = pickSlotKey(routeID); // 取 slot key
      const slot = slots[slotKey]; // 找 slot
      if (!slot) return; // 無 slot 就跳過
      const btn = document.createElement("button"); // 建按鈕
      btn.className = "route-btn"; // 套 class
      btn.type = "button"; // type=button
      btn.textContent = routeID; // 顯示 routeID
      btn.setAttribute("aria-label", `查看路線 ${routeID}`); // 無障礙
      btn.addEventListener("click", () => { // 點擊事件
        location.href = `route/route.html?route=${encodeURIComponent(routeID)}&area=${encodeURIComponent(area)}&style=${encodeURIComponent(style)}`; // 跳轉
      }); // 事件結束
      slot.appendChild(btn); // 插入
    }); // forEach 結束
  } catch (err) { // catch：失敗
    console.error("[routeseatch] error ❌", err); // 印錯誤
  } // try/catch 結束
}); // DOMContentLoaded 結束