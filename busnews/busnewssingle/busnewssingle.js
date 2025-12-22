/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] busnewssingle.js | 公告單筆詳情頁（由 hash 指定 newsID） */ // 模組註解-資訊
/* 流程：讀取 location.hash → fetch busnews.json → find 對應公告 → 塞入欄位 */ // 模組註解-流程
/* 原則：本檔只負責渲染；不處理選單（選單由 aurorabusmenu.js 管） */ // 模組註解-原則
/* ========================================================================== */ // 模組註解-框線
document.addEventListener("DOMContentLoaded", async () => { // 入口：DOM 完成
  const pageNewsId = document.getElementById("pageNewsId"); // 標題編號容器
  const vId = document.getElementById("vId"); // 欄位：公告編號
  const vDate = document.getElementById("vDate"); // 欄位：發布日期
  const vRelat = document.getElementById("vRelat"); // 欄位：相關
  const vSummary = document.getElementById("vSummary"); // 欄位：摘要
  const vInfo = document.getElementById("vInfo"); // 欄位：詳細資訊
  const newsID = decodeURIComponent((location.hash || "").replace("#", "").trim()); // 解析 hash 的 newsID
  if (!newsID) { // 防呆：沒帶編號
    pageNewsId && (pageNewsId.textContent = "（未指定公告編號）"); // 標題提示
    vInfo && (vInfo.textContent = "請從公告列表點進來。"); // 內容提示
    return; // 結束
  } // 防呆區塊結束
  try { // 例外處理：開始
    const res = await fetch("../busnews.json", { cache: "no-store" }); // 讀 JSON（禁快取）
    if (!res.ok) throw new Error("讀取 busnews.json 失敗：" + res.status); // HTTP 檢查
    const data = await res.json(); // 轉 JSON
    const list = data["公告資訊"]; // 取陣列：公告資訊
    if (!Array.isArray(list)) throw new Error("JSON 結構錯誤：找不到「公告資訊」陣列"); // 結構檢查
    const item = list.find(x => String(x.newsID) === String(newsID)); // 找單筆公告
    if (!item) { // 找不到資料
      pageNewsId && (pageNewsId.textContent = ` ${newsID}`); // 標題仍顯示編號
      vInfo && (vInfo.textContent = "找不到此公告資料（公告編號不存在）"); // 顯示原因
      return; // 結束
    } // 找不到資料結束
    pageNewsId && (pageNewsId.textContent = ` ${item.newsID}`); // 標題顯示公告編號
    vId && (vId.textContent = item.newsID ?? ""); // 塞入：公告編號
    vDate && (vDate.textContent = item.newsdate ?? ""); // 塞入：發布日期
    vRelat && (vRelat.textContent = item.relat ?? ""); // 塞入：相關
    vSummary && (vSummary.textContent = item.summary ?? ""); // 塞入：摘要
    vInfo && (vInfo.textContent = item.information ?? ""); // 塞入：詳細資訊
  } catch (err) { // 例外處理：失敗
    console.error("公告詳情載入失敗：", err); // 印錯誤
    vInfo && (vInfo.textContent = "公告詳情載入失敗（請看 Console）"); // UI 提示
  } // try/catch 結束
}); // DOMContentLoaded 結束