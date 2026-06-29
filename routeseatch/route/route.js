/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] route.js | 第三層 route 頁：負責把 routeID 帶去時刻/票價頁，並提供回 routeseatch */ // 模組註解-資訊
/* 流程：讀取 URL(routeID/area/style) → 防呆 → 綁定 btnTime/btnFare/btnBackseatch 點擊跳轉 */ // 模組註解-流程
/* 架構：route 位於 /routeseatch/route/，跳到第二層需用 ../../timeseatch 與 ../../ticketseatch */ // 模組註解-架構
/* 強化點：一律輸出 routeID + route（相容舊版），並把 routeID 存到 sessionStorage 當保底 */ // 模組註解-強化
/* ========================================================================== */ // 模組註解-框線

"use strict"; // 嚴格模式（避免隱性全域） //

document.addEventListener("DOMContentLoaded", async () => { // DOM 載入完成後執行（確保元素存在） //

  const params = new URLSearchParams(window.location.search); // 取得 URL query 參數 //
  const legacyRoute = (params.get("route") || "").trim(); // 相容舊參數 route（若存在） //
  const routeID = (params.get("routeID") || legacyRoute || "").trim(); // 正式參數 routeID（優先） //
  const area = (params.get("area") || "").trim(); // area：NTP / TY / FB（可能為空） //
  const style = (params.get("style") || "").trim(); // style：city / freeway（可能為空） //

  if (!params.get("routeID") && legacyRoute) { // 若網址只有舊 route=，沒有 routeID= //
    params.set("routeID", legacyRoute); // 補上 routeID=（正式參數） //
    params.delete("route"); // 移除舊 route=（避免舊邏輯誤判） //
    history.replaceState({}, "", `${location.pathname}?${params.toString()}`); // 不刷新，直接導正 URL 顯示為 routeID= //
  } // if 結束（導正 URL） //

  const buildParentUrl = () => { // 建立「父層 routeseatch.html」URL 的工具函式 //
    const q = new URLSearchParams(); // 建立 query 物件 //
    if (area) q.set("area", area); // 若有 area 就帶上 //
    if (style) q.set("style", style); // 若有 style 就帶上 //
    return `../routeseatch.html?${q.toString()}`; // route/ 的父層路徑就是 ../routeseatch.html //
  }; // buildParentUrl 結束 //

  const parentUrl = buildParentUrl(); // 組出父層 URL（含 area/style） //

  if (document.body) document.body.dataset.parentHref = parentUrl; // 覆寫 body 的 data-parent-href（給 aurorabusgoback.js 用） //

  try { sessionStorage.setItem("lastRouteSearchUrl", parentUrl); } catch (e) {} // 記住最後一次路線查詢 URL（防瀏覽器返回變原型） //

  const mapSearchLabel = (a, s) => { // 依 area/style 產生「回到****路線查詢」的****字樣 //
    const key = `${a}_${s}`; // 組合鍵值 //
    if (key === "NTP_city") return "新北市區公車"; // 新北市區公車 //
    if (key === "TY_city") return "桃園市區公車"; // 桃園市區公車 //
    if (key === "FB_freeway") return "國道客運"; // 國道客運 //
    return "路線"; // 缺參數時保底字（回到路線查詢） //
  }; // mapSearchLabel 結束 //

  const btnBackseatch = document.getElementById("btnBackseatch"); // route.html 的「回到路線查詢」按鈕 //
  if (btnBackseatch) { // 若按鈕存在 //
    const label = mapSearchLabel(area, style); // 取得對應文案 //
    btnBackseatch.textContent = `回到${label}路線查詢`; // 動態改字 //
    btnBackseatch.addEventListener("click", (e) => { // 綁定點擊事件 //
      e.preventDefault(); // 阻止預設 //
      location.href = parentUrl; // 回父層 routeseatch.html 並保留 area/style //
    }); // 事件綁定結束 //
  } // btnBackseatch 結束 //

  const titleEl = document.getElementById("pageRouteTitle"); // 標題 span（顯示路線名稱） //
  const billingEl = document.getElementById("billingText"); // 收費方式文字區 //
  const imgEl = document.getElementById("routeImg"); // 路線簡圖 img //
  const btnRoutePreview = document.getElementById("btnRoutePreview"); // 開啟簡圖預覽按鈕 //
  const routePreviewModal = document.getElementById("routePreviewModal"); // 簡圖預覽 modal //
  const routePreviewImg = document.getElementById("routePreviewImg"); // 簡圖預覽大圖 //
  const btnCloseRoutePreview = document.getElementById("btnCloseRoutePreview"); // 關閉簡圖預覽按鈕 //
  const routeDownloadBlock = document.getElementById("routeDownloadBlock"); // 下載區塊 //
  const routeDownloadLink = document.getElementById("routeDownloadLink"); // 下載按鈕 //
  const keyListEl = document.getElementById("keyStopList"); // 重點站 UL //
  const newsRowsEl = document.getElementById("newsRows"); // 公告 rows 容器 //
  const routeNoInNews = document.getElementById("routeNoInNews"); // 公告標題內路線號 span //
  const btnTime = document.getElementById("btnTime"); // 時刻查詢按鈕 //
  const btnFare = document.getElementById("btnFare"); // 票價查詢按鈕 //

  const JSON_PATH = "../routeseatch.php"; // 虛擬 JSON / PHP API 路徑 //

  const setText = (el, text) => { if (el) el.textContent = text ?? ""; }; // 安全塞文字（避免 null error） //

  const auroraHref = async (url) => { // 統一跳轉 helper（走 Logo Animation，無則直接跳） //
    if (window.AuroraBusLogoAnimation?.href) { // 若動畫模組存在 //
      await window.AuroraBusLogoAnimation.href(url); // 走動畫跳轉 //
    } else { // 否則 //
      location.href = url; // 直接跳轉 //
    } // if/else 結束 //
  }; // auroraHref 結束 //

  const openRoutePreview = () => { // 開啟路線簡圖預覽 modal //
    if (!routePreviewModal || !routePreviewImg || !imgEl || !imgEl.src) return; // 無圖不開啟 //
    routePreviewImg.src = imgEl.currentSrc || imgEl.src; // 同步目前簡圖來源到預覽圖 //
    routePreviewImg.alt = imgEl.alt || "路線簡圖預覽"; // 同步替代文字 //
    routePreviewModal.classList.remove("is-hidden"); // 顯示 modal //
    routePreviewModal.setAttribute("aria-hidden", "false"); // 無障礙：標示已開啟 //
    document.body.classList.add("no-scroll"); // 鎖住背景捲動 //
  }; // openRoutePreview 結束 //

  const closeRoutePreview = () => {
    if (!routePreviewModal) return;

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    routePreviewModal.classList.add("is-hidden");
    routePreviewModal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("no-scroll");

    if (btnRoutePreview) {
      btnRoutePreview.focus();
    }
  }; // closeRoutePreview 結束 //

  if (!routeID) { // 若 routeID 缺失（也沒有舊 route） //
    setText(titleEl, "（缺少 routeID 參數）"); // 顯示缺參數提示 //
    return; // 結束 //
  } // 防呆結束 //

  btnTime?.addEventListener("click", () => { // 點「時刻查詢」 //
    const q = new URLSearchParams(); // 建 query //
    q.set("routeID", routeID); // routeID 必帶 //
    if (area) q.set("area", area); // 保留 area //
    if (style) q.set("style", style); // 保留 style //
    auroraHref(`../../timeseatch/timeseatch.html?${q.toString()}`); // 跳第二層時刻查詢 //
  }); // btnTime 綁定結束 //

  btnFare?.addEventListener("click", () => { // 點「票價查詢」 //
    const q = new URLSearchParams(); // 建 query //
    q.set("routeID", routeID); // routeID 必帶 //
    if (area) q.set("area", area); // 保留 area //
    if (style) q.set("style", style); // 保留 style //
    auroraHref(`../../ticketseatch/ticketseatch.html?${q.toString()}`); // 跳第二層票價查詢 //
  }); // btnFare 綁定結束 //

  btnRoutePreview?.addEventListener("click", openRoutePreview); // 點縮圖開預覽 //
  btnCloseRoutePreview?.addEventListener("click", closeRoutePreview); // 點 X 關閉預覽 //
  routePreviewModal?.querySelector("[data-close='routePreview']")?.addEventListener("click", closeRoutePreview); // 點遮罩關閉預覽 //

  document.addEventListener("keydown", (e) => { // ESC 可關閉簡圖預覽 //
    if (e.key === "Escape" && routePreviewModal && !routePreviewModal.classList.contains("is-hidden")) {
      closeRoutePreview(); // 關閉預覽 //
    } // if 結束 //
  }); // keydown 結束 //

  try { // try：載入 JSON + 渲染 //

    const res = await fetch(JSON_PATH, { cache: "no-store" }); // 請求 PHP / JSON（禁快取） //
    if (!res.ok) throw new Error(`讀取 routeseatch.php 失敗：${res.status}`); // HTTP 狀態檢查 //
    const data = await res.json(); // 轉 JSON 物件 //
    const payload = data?.data || data; // 相容 C# 包 data

    const routes = payload["路線資料集"]; // 路線資料集 //
    const stops = payload["路線站點"]; // 路線站點 //
    const news = payload["路線公告"]; // 路線公告 //

    if (!Array.isArray(routes)) throw new Error("結構錯誤：找不到「路線資料集」陣列"); // 結構檢查 //
    if (!Array.isArray(stops)) throw new Error("結構錯誤：找不到「路線站點」陣列"); // 結構檢查 //
    if (!Array.isArray(news)) throw new Error("結構錯誤：找不到「路線公告」陣列"); // 結構檢查 //

    const r = routes.find(x => String(x.routeID) === String(routeID)); // 找到該 routeID 的路線資料 //
    if (!r) { // 若找不到 //
      setText(titleEl, `${routeID}（找不到此路線）`); // 顯示提示 //
      return; // 結束 //
    } // if 結束 //

    setText(titleEl, `${r.routeID} ${r.routename || ""}`.trim()); // 設定標題：路線號 + 名稱 //
    setText(routeNoInNews, r.routeID); // 設定公告標題內路線號 //
    setText(billingEl, r.tickettype || ""); // 設定收費方式 //

    const normalizeRouteImgPath = (p = "") => String(p).replace(/^\/+/, "").trim(); // 圖片路徑正規化（去前導 /） //

    if (imgEl) { // 若有圖片元素 //
      const fixed = normalizeRouteImgPath(r.routeimg); // 整理圖片路徑 //
      if (fixed) { // 若有路徑 //
        const imgUrl = new URL("../" + fixed, window.location.href).toString(); // 組出圖片完整 URL //
        imgEl.style.display = "block"; // 顯示縮圖 //
        imgEl.src = imgUrl; // 設定縮圖來源 //

        imgEl.onerror = () => { // 若圖片載入失敗 //
          imgEl.style.display = "none"; // 隱藏縮圖 //
          if (btnRoutePreview) btnRoutePreview.style.display = "none"; // 隱藏預覽入口 //
          if (routeDownloadBlock) routeDownloadBlock.style.display = "none"; // 隱藏下載區 //
        }; // onerror 結束 //

        if (btnRoutePreview) { // 若有預覽按鈕 //
          btnRoutePreview.style.display = "inline-flex"; // 顯示可點預覽按鈕 //
          btnRoutePreview.disabled = false; // 啟用按鈕 //
        } // if 結束 //

        if (routePreviewImg) routePreviewImg.src = imgUrl; // 預先同步 modal 大圖 //

        if (routeDownloadLink && routeDownloadBlock) { // 若有下載按鈕與區塊 //
          routeDownloadLink.href = imgUrl; // 指向原始圖片 //
          routeDownloadLink.setAttribute("download", `aurorabus route_${r.routeID || routeID}`); // 設定下載檔名 //
          routeDownloadLink.textContent = "下載檔案"; // 設定按鈕文字 //
          routeDownloadBlock.style.display = "flex"; // 顯示下載區塊 //
        } // if 結束 //
      } else { // 若無圖片路徑 //
        imgEl.style.display = "none"; // 隱藏縮圖 //
        if (btnRoutePreview) btnRoutePreview.style.display = "none"; // 隱藏預覽入口 //
        if (routeDownloadBlock) routeDownloadBlock.style.display = "none"; // 隱藏下載區塊 //
      } // if/else 結束 //
    } // imgEl 結束 //

    const keyStops = stops // 建立重點站資料 //
      .filter(s => String(s.routeID) === String(routeID) && s.keysta !== null && s.keysta !== undefined && s.keysta !== "") // 篩選：同 routeID 且有 keysta //
      .map(s => ({ k: Number(s.keysta), name: s.staname })) // 轉型：keysta -> Number //
      .filter(x => Number.isFinite(x.k) && x.name) // 防呆：必須有站名且 keysta 是數字 //
      .sort((a, b) => a.k - b.k); // 依 keysta 小到大排序 //

    if (keyListEl) { // 若 UL 存在 //
      keyListEl.innerHTML = ""; // 清空舊內容 //
      if (!keyStops.length) { // 若無重點站 //
        keyListEl.innerHTML = `<li><span class="k-name">（無重點站點資料）</span></li>`; // 顯示提示 //
      } else { // 若有重點站 //
        keyStops.forEach(x => { // 逐站渲染 //
          const li = document.createElement("li"); // 建立 li //
          li.innerHTML = `<span class="k-label"></span><span class="k-name">${x.name}</span>`; // 套用樣式 //
          keyListEl.appendChild(li); // 插入列表 //
        }); // forEach 結束 //
      } // if/else 結束 //
    } // keyListEl 結束 //

    const relatedNews = news.filter(n => String(n.relat) === String(routeID)); // 只留 relat=routeID 的公告 //

    if (newsRowsEl) { // 若公告容器存在 //
      newsRowsEl.innerHTML = ""; // 清空舊公告 //
      if (!relatedNews.length) { // 若沒有公告 //
        const row = document.createElement("div"); // 建立一列 //
        row.className = "news-row empty"; // 套 class //
        row.textContent = "此路線無公告"; // 顯示文字 //
        row.style.display = "flex"; // 改成 flex 方便置中 //
        row.style.justifyContent = "center"; // 水平置中 //
        row.style.alignItems = "center"; // 垂直置中 //
        row.style.textAlign = "center"; // 文字置中 //
        row.style.fontWeight = "900"; // 加粗 //
        row.style.color = "red"; // 顯示紅字 //
        newsRowsEl.appendChild(row); // 插入 //
      } else { // 若有公告 //
        relatedNews.forEach(n => { // 逐筆公告 //
          const nid = encodeURIComponent(n.newsID ?? ""); // 編碼公告編號 //
          const toSingle = `../../busnews/busnewssingle/busnewssingle.html#${nid}`; // 單筆公告頁 //
          const row = document.createElement("div"); // 建立 row //
          row.className = "news-row"; // 套 class //
          row.innerHTML = `
            <div><a class="news-link" href="${toSingle}">${n.newsID ?? ""}</a></div>
            <div>${n.newsdate ?? ""}</div>
            <div>${n.relat ?? ""}</div>
            <div class="summary">${n.summary ?? ""}</div>
          `; // 填入四欄 //
          newsRowsEl.appendChild(row); // 插入 //
        }); // forEach 結束 //
      } // if/else 結束 //
    } // newsRowsEl 結束 //

  } catch (err) { // catch：載入失敗 //
    console.error("[route] load failed:", err); // 印出錯誤 //
    setText(titleEl, `${routeID}（載入失敗）`); // UI 顯示載入失敗 //
  } // try/catch 結束 //

}); // DOMContentLoaded 結束 //
/* ========================================================================== */ // 模組註解-框線