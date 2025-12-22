/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] route.js | 單一路線頁：標題/收費/簡圖/重點站/路線公告 */ // 模組註解-資訊
/* 參數：?route=xxxx；資料：../routeseatch.json（路線資料集/路線站點/路線公告） */ // 模組註解-資料
/* ========================================================================== */ // 模組註解-框線
document.addEventListener("DOMContentLoaded", async () => { // 入口：DOM 完成
  const params = new URLSearchParams(location.search); // 解析 query
  const routeID = (params.get("route") || "").trim(); // 取 route
  const titleEl = document.getElementById("pageRouteTitle"); // 標題
  const billingEl = document.getElementById("billingText"); // 收費方式
  const imgEl = document.getElementById("routeImg"); // 路線簡圖 img
  const keyListEl = document.getElementById("keyStopList"); // 重點站 UL
  const newsRowsEl = document.getElementById("newsRows"); // 公告容器
  const routeNoInNews = document.getElementById("routeNoInNews"); // 公告標題內路線號
  const btnTime = document.getElementById("btnTime"); // 時刻查詢 btn
  const btnFare = document.getElementById("btnFare"); // 票價查詢 btn
  const JSON_PATH = "../routeseatch.json"; // JSON 路徑
  if (!routeID) { // 防呆：沒 route
    if (titleEl) titleEl.textContent = "（未指定路線）"; // 顯示提示
    return; // 結束
  } // 防呆結束
  btnTime?.addEventListener("click", () => { // 綁時刻按鈕
    location.href = `../../timeseatch/timeseatch.html?route=${encodeURIComponent(routeID)}`; // 跳轉
  }); // 事件結束
  btnFare?.addEventListener("click", () => { // 綁票價按鈕
    location.href = `../../ticketseatch/ticketseatch.html?route=${encodeURIComponent(routeID)}`; // 跳轉
  }); // 事件結束
  const setText = (el, text) => { if (el) el.textContent = text ?? ""; }; // 小工具：安全塞字
  try { // try：載入
    const res = await fetch(JSON_PATH, { cache: "no-store" }); // fetch（禁快取）
    if (!res.ok) throw new Error("讀取 routeseatch.json 失敗：" + res.status); // HTTP 檢查
    const data = await res.json(); // 轉 JSON
    const routes = data["路線資料集"]; // 取路線資料集
    const stops = data["路線站點"]; // 取路線站點
    const news = data["路線公告"]; // 取路線公告
    if (!Array.isArray(routes)) throw new Error("結構錯誤：找不到「路線資料集」陣列"); // 結構檢查
    if (!Array.isArray(stops)) throw new Error("結構錯誤：找不到「路線站點」陣列"); // 結構檢查
    if (!Array.isArray(news)) throw new Error("結構錯誤：找不到「路線公告」陣列"); // 結構檢查
    const r = routes.find(x => String(x.routeID) === String(routeID)); // 找路線
    if (!r) { // 找不到
      setText(titleEl, `${routeID}（找不到此路線）`); // 顯示提示
      return; // 結束
    } // 找不到結束
    setText(titleEl, `${r.routeID} ${r.routename || ""}`.trim()); // 標題：路線 + 名稱
    setText(routeNoInNews, r.routeID); // 公告標題內路線號
    setText(billingEl, r.tickettype || ""); // 塞收費方式
    function normalizeRouteImgPath(p = "") { // 工具：修正簡圖路徑
      let path = String(p).replace(/^\/+/, "").trim(); // 清理 path
      if (!path) return ""; // 空值就回空
      if (String(routeID) === "9021") { // 特例：9021
        return "route/HWAShighway/route9021.png"; // 強制正確路徑
      } // 特例結束
      path = path.replace(/^route\/hwas\//i, "route/HWAShighway/"); // 容錯：hwas→HWAShighway
      return path; // 回傳修正後
    } // normalizeRouteImgPath 結束
    if (imgEl) { // 有 img 才處理
      const fixed = normalizeRouteImgPath(r.routeimg); // 修正路徑
      if (fixed) { // 有路徑
        const imgUrl = new URL("../" + fixed, location.href).toString(); // 組成完整 URL
        imgEl.style.display = "block"; // 顯示 img
        imgEl.src = imgUrl; // 設定 src
        imgEl.onerror = () => { // 圖片載入失敗
          imgEl.style.display = "none"; // 隱藏 img
          const wrap = imgEl.closest(".map-wrap"); // 找包裹容器
          if (wrap) wrap.insertAdjacentHTML("beforeend", `<div class="img-missing">找不到路線簡圖：${fixed}</div>`); // 顯示錯誤提示
        }; // onerror 結束
      } else { // 無路徑
        imgEl.style.display = "none"; // 隱藏 img
      } // if/else 結束
    } // imgEl 結束
    const keyStops = stops // 產生重點站
      .filter(s => String(s.routeID) === String(routeID) && s.keysta !== null && s.keysta !== undefined && s.keysta !== "") // 篩 keysta
      .map(s => ({ k: Number(s.keysta), name: s.staname })) // 轉型
      .filter(x => Number.isFinite(x.k) && x.name) // 防呆
      .sort((a, b) => a.k - b.k); // 依序排序
    if (keyListEl) { // 有 UL 才處理
      keyListEl.innerHTML = ""; // 清空
      if (!keyStops.length) { // 無重點站
        keyListEl.innerHTML = `<li><span class="k-name">（無重點站點資料）</span></li>`; // 顯示提示
      } else { // 有重點站
        keyStops.forEach(x => { // 逐站渲染
          const li = document.createElement("li"); // 建 li
          li.innerHTML = `<span class="k-label">捷運站點:</span><span class="k-name">${x.name}</span>`; // 模板
          keyListEl.appendChild(li); // 插入
        }); // forEach 結束
      } // if/else 結束
    } // keyListEl 結束
    const relatedNews = news.filter(n => String(n.relat) === String(routeID)); // 篩相關公告
    if (newsRowsEl) { // 有容器才處理
      newsRowsEl.innerHTML = ""; // 清空
      if (!relatedNews.length) { // 無公告
        newsRowsEl.innerHTML = `<div class="news-row empty">此路線無公告</div>`; // 顯示提示
      } else { // 有公告
        relatedNews.forEach(n => { // 逐筆渲染
          const nid = encodeURIComponent(n.newsID ?? ""); // 編碼 newsID
          const toSingle = `../../busnews/busnewssingle/busnewssingle.html#${nid}`; // 單筆頁連結
          const row = document.createElement("div"); // 建 row
          row.className = "news-row"; // 套 class
          row.innerHTML = ` // 模板：公告列
            <div><a class="news-link" href="${toSingle}">${n.newsID ?? ""}</a></div>
            <div>${n.newsdate ?? ""}</div>
            <div>${n.relat ?? ""}</div>
            <div class="summary">${n.summary ?? ""}</div>
          `; // 模板結束
          newsRowsEl.appendChild(row); // 插入
        }); // forEach 結束
      } // if/else 結束
    } // newsRowsEl 結束
  } catch (err) { // catch：失敗
    console.error("[route] load failed:", err); // 印錯誤
    setText(titleEl, `${routeID}（載入失敗）`); // UI 提示
  } // try/catch 結束
}); // DOMContentLoaded 結束