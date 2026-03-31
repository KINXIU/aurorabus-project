/* ==========================================================================
[A 模組資訊]
檔案名稱：busnewssingle.js
用途：公告單筆詳情頁渲染（由 URL hash 指定 newsID，載入單筆公告與附件後填入 DOM）
輸入：
- location.hash：#newsID
- fetch：busnewssingle.php?newsID=xxx（回傳 JSON）
輸出：
- 將單筆公告欄位寫入：#pageNewsId #vId #vDate #vRelat #vSummary #vInfo
- 若有附件則寫入：#vFiles，並顯示 #fileBlock
概略流程：
1) DOMContentLoaded 取得 DOM 目標
2) 解析 hash 取得 newsID
3) 呼叫 busnewssingle.php 讀取單筆公告 JSON
4) 寫入公告欄位
5) 依附件資料決定是否顯示附件區
========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  /* [1] 取得頁面上需要寫入的 DOM 元素 */
  const pageNewsId = document.getElementById("pageNewsId");
  const vId = document.getElementById("vId");
  const vDate = document.getElementById("vDate");
  const vRelat = document.getElementById("vRelat");
  const vSummary = document.getElementById("vSummary");
  const vInfo = document.getElementById("vInfo");
  const fileBlock = document.getElementById("fileBlock");
  const vFiles = document.getElementById("vFiles");

  /* [2] 從網址 hash 讀取公告編號，例如：#2026001 */
  const newsID = decodeURIComponent((location.hash || "").replace("#", "").trim());

  /* [3] 小工具：顯示錯誤或提示訊息到詳細資訊區 */
  const showMessage = (message) => {
    if (vInfo) vInfo.textContent = message;
  };

  /* [4] 若沒有 newsID，直接顯示提示並結束 */
  if (!newsID) {
    if (pageNewsId) pageNewsId.textContent = "（未指定公告編號）";
    showMessage("請從公告列表點進來。");
    if (fileBlock) fileBlock.style.display = "none";
    return;
  }

  try {
    /* [5] 呼叫 single 專用 API，取得單篇公告與附件資料 */
    const res = await fetch(`busnewssingle.php?newsID=${encodeURIComponent(newsID)}`, {
      cache: "no-store"
    });

    if (!res.ok) {
      throw new Error("讀取 busnewssingle.php 失敗：" + res.status);
    }

    const data = await res.json();
    const payload = data?.data || data;

    /* [6] 若 API 回傳失敗，拋出錯誤 */
    if (!payload) {
      throw new Error(data?.message || "single_api_failed");
    }

    /* [7] 讀取公告主資料與附件陣列 */
    const item = payload["公告資訊"];
    const files = Array.isArray(payload["公告附件"]) ? payload["公告附件"] : [];

    /* [8] 若找不到公告資料，顯示訊息 */
    if (!item) {
      if (pageNewsId) pageNewsId.textContent = ` ${newsID}`;
      showMessage("找不到此公告資料（公告編號不存在）");
      if (fileBlock) fileBlock.style.display = "none";
      return;
    }

    /* [9] 將公告主資料填入頁面 */
    if (pageNewsId) pageNewsId.textContent = ` ${item.newsID ?? newsID}`;
    if (vId) vId.textContent = item.newsID ?? "";
    if (vDate) vDate.textContent = item.newsdate ?? "";
    if (vRelat) vRelat.textContent = item.relat ?? "";
    if (vSummary) vSummary.textContent = item.summary ?? "";
    if (vInfo) vInfo.textContent = item.information ?? "";

    /* [10] 若有附件，建立附件卡片與下載按鈕 */
    if (fileBlock && vFiles) {
      if (files.length > 0) {
        const html = files.map((file) => {
          /* [10-1] 取出資料表中的相對路徑與顯示名稱 */
          const rawPath = String(file.data || "").trim();
          const fileName = String(file.dataname || "下載附件").trim();

          /* [10-2] 因 single 頁位於 busnews/busnewssingle/，所以要回到專案根目錄兩層 */
          const fileUrl = rawPath ? `${rawPath}` : "#";

          /* [10-3] 回傳附件卡片 HTML */
          return `
            <div class="file-item">
              <div class="file-name">${fileName}</div>
              <a class="file-link" href="${encodeURI(fileUrl)}" target="_blank" download download="${fileName}">
                下載附件
              </a>
            </div>
          `;
        }).join("");

        /* [10-4] 將所有附件卡片寫入附件容器並顯示區塊 */
        vFiles.innerHTML = html;
        fileBlock.style.display = "grid";
      } else {
        /* [10-5] 若沒有附件，整塊隱藏 */
        vFiles.innerHTML = "";
        fileBlock.style.display = "none";
      }
    }
  } catch (err) {
    /* [11] 若 API 請求失敗或解析失敗，顯示錯誤 */
    console.error("公告詳情載入失敗：", err);
    showMessage("公告詳情載入失敗（請看 Console）");
    if (fileBlock) fileBlock.style.display = "none";
  }
});