/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] routeseatch.js | 路線查詢：依 area/style 篩選 → 分到 routeSlot1~9 */ // 模組註解-資訊
/* 流程：讀取 query(area/style)（無參數則用最後分類）→ fetch routeseatch.php → 篩選排序 → 分配 slot → 綁按鈕跳轉 */ // 模組註解-流程
/* 參數：?area=TY|NTP|FB & style=city|freeway；資料：routeseatch.php key「路線資料集」 */ // 模組註解-資料
/* 原則：本檔只負責路線查詢篩選與分配；不改動資料來源 */ // 模組註解-原則
/* ========================================================================== */ // 模組註解-框線

"use strict"; // 嚴格模式 //

document.addEventListener("DOMContentLoaded", async () => { // 入口：DOM ready //

  const params = new URLSearchParams(location.search); // 解析 URL query //
  const area = (params.get("area") || "").trim(); // 取得 area //
  const style = (params.get("style") || "").trim(); // 取得 style //

  // ✅ 若 routeseatch.html 沒帶參數（回上一頁很常發生）就自動導回最後一次有效查詢 //
  if (!area || !style) { // 條件：缺 area 或缺 style //
    try { // try：讀取 sessionStorage //
      const last = sessionStorage.getItem("lastRouteSearchUrl") || ""; // 讀取最後一次的查詢 URL //
      if (last && last.includes("area=") && last.includes("style=")) { // 確保 last 是有效版本 //
        location.replace(last); // ✅ 直接 replace 回有效查詢（不污染歷史） //
        return; // 結束（避免繼續跑下面渲染） //
      } // if 結束 //
    } catch (e) {} // 忽略錯誤（不致命） //
  } // if 結束 //

  // ✅ 若本頁參數完整，就把自己存成最後一次有效查詢（給 route.html / browser back 使用） //
  try { // try：寫入 sessionStorage //
    const current = `${location.pathname}?${params.toString()}`; // 組合目前頁 URL（相對路徑） //
    sessionStorage.setItem("lastRouteSearchUrl", current); // 存最後查詢 URL //
  } catch (e) {} // 忽略錯誤 //

  // 副標題對照（顯示「新北市區公車 / 桃園市區公車 / 國道客運」） //
  const subtitleMap = { // 對照表 //
    "NTP_city": "新北市區公車", // NTP + city //
    "TY_city": "桃園市區公車", // TY + city //
    "FB_freeway": "國道客運", // FB + freeway //
  }; // map 結束 //

  const subtitleEl = document.querySelector(".page-subtitle"); // 取得副標題元素 //
  if (subtitleEl) subtitleEl.textContent = subtitleMap[`${area}_${style}`] || "全部路線"; // 設定副標題 //

  const slots = {}; // slot 字典 //
  for (let i = 1; i <= 9; i++) { // 迴圈 1~9 //
    slots[String(i)] = document.getElementById(`routeSlot${i}`); // 取得 slot 元素 //
  } // for 結束 //

  const boardEl = document.querySelector(".route-board"); // 取得主要容器（顯示查無路線用） //

  async function loadRouteDataset() { // 載入路線資料集 //
    const res = await fetch("routeseatch.php", { cache: "no-store" }); // 讀取 虛擬JSON（禁快取） //
    if (!res.ok) throw new Error("讀取 routeseatch.php 失敗：" + res.status); // HTTP 檢查 //
    const data = await res.json(); // 轉 JSON //
    const payload = data?.data || data; // 相容 C# 包 data
    const list = payload["路線資料集"]; // 取路線資料集 //
    if (!Array.isArray(list)) throw new Error("結構錯誤：找不到「路線資料集」陣列"); // 結構檢查 //
    return list; // 回傳 //
  } // loadRouteDataset 結束 //

  function clearSlots() { // 清空 slot //
    Object.values(slots).forEach(s => { if (s) s.innerHTML = ""; }); // 清空所有 slot //
    const old = document.getElementById("noRouteMsg"); // 找舊提示 //
    if (old) old.remove(); // 移除舊提示 //
  } // clearSlots 結束 //

  function pickSlotKey(routeID) { // 分配 slot：看第一碼 //
    const ch = String(routeID || "").trim().charAt(0); // 取第一字元 //
    return /^[1-9]$/.test(ch) ? ch : "9"; // 若不是 1~9 就丟 9 //
  } // pickSlotKey 結束 //

  try { // try：主流程 //
    let list = await loadRouteDataset(); // 讀資料 //

    if (area) list = list.filter(r => String(r.routearea || "").trim() === area); // 篩 area //
    if (style) list = list.filter(r => String(r.routestyle || "").trim() === style); // 篩 style //

    list.sort((a, b) => String(a.routeID).localeCompare(String(b.routeID), "zh-Hant")); // 依 routeID 排序 //

    clearSlots(); // 清空 UI //

    if (!list.length && boardEl) { // 若查無路線 //
      const msg = document.createElement("div"); // 建提示 //
      msg.id = "noRouteMsg"; // id //
      msg.textContent = "查無符合條件的路線"; // 文案 //
      msg.style.cssText = "text-align:center;font-weight:900;color:red;padding:18px 0;"; // 樣式 //
      boardEl.appendChild(msg); // 插入 //
      return; // 結束 //
    } // if 結束 //

    list.forEach(r => { // 逐筆渲染 //
      const routeID = String(r.routeID ?? "").trim(); // 取 routeID //
      if (!routeID) return; // 空值跳過 //

      const slotKey = pickSlotKey(routeID); // 算 slot key //
      const slot = slots[slotKey]; // 找 slot //
      if (!slot) return; // 無 slot 跳過 //

      const btn = document.createElement("button"); // 建按鈕 //
      btn.className = "route-btn"; // class //
      btn.type = "button"; // type //
      btn.textContent = routeID; // 顯示路線號 //
      btn.addEventListener("click", () => { // 點擊進 route.html //
        const q = new URLSearchParams(); // 建 query //
        q.set("routeID", routeID); // ✅ 正式 routeID 參數 //
        q.set("area", area); // ✅ 保留 area //
        q.set("style", style); // ✅ 保留 style //
        location.href = `route/route.html?${q.toString()}`; // ✅ 進第三層 route/route.html //
      }); // 事件結束 //

      slot.appendChild(btn); // 插入按鈕 //
    }); // forEach 結束 //

  } catch (err) { // catch：錯誤 //
    console.error("[routeseatch] error ❌", err); // 印出錯誤 //
  } // try/catch 結束 //

}); // DOMContentLoaded 結束 //

/* ========================================================================== */ // 模組註解-框線