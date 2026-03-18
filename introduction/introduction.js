/* ==========================================================================
[A 模組資訊]
檔案名稱：introduction.js
用途：
1) 首頁：讀取 introduction.txt 顯示簡介摘要
2) 客運簡介頁：顯示 introduction.pdf 並提供下載按鈕
========================================================================== */

document.addEventListener("DOMContentLoaded", async () => {
  /* ------------------------------------------------------------------------
     [1] 首頁客運簡介（TXT）
     ------------------------------------------------------------------------ */
  const homeIntroEl = document.getElementById("homeIntroductionText");

  if (homeIntroEl) {
    try {
      const res = await fetch("introduction/introduction.txt", { cache: "no-store" });
      if (!res.ok) throw new Error(`讀取客運簡介失敗：${res.status}`);

      const text = await res.text();
      const cleanText = String(text || "").replace(/\r/g, "");

      homeIntroEl.textContent = cleanText || "目前尚無客運簡介內容";
    } catch (err) {
      console.error("首頁客運簡介載入失敗：", err);
      homeIntroEl.textContent = "客運簡介載入失敗";
    }
  }

  /* ------------------------------------------------------------------------
     [2] 客運簡介主頁（PDF）
     ------------------------------------------------------------------------ */
  const frameEl = document.getElementById("introductionFrame");
  const viewerEl = document.getElementById("introduction");
  const downloadBlock = document.getElementById("introductionDownloadBlock");
  const downloadLink = document.getElementById("introductionDownloadLink");

  if (frameEl && viewerEl) {
    const pdfPath = "introduction.pdf";
    const pdfName = "客運簡介.pdf";

    try {
      frameEl.src = pdfPath;

      if (downloadLink && downloadBlock) {
        downloadLink.href = pdfPath;
        downloadLink.setAttribute("download", pdfName);
        downloadLink.textContent = "下載檔案";
        downloadBlock.style.display = "flex";
      }
    } catch (err) {
      console.error(err);
      viewerEl.innerHTML = `
        <div class="introduction-error">
          無法載入客運簡介 PDF，請確認檔案路徑是否正確
        </div>
      `;
      if (downloadBlock) downloadBlock.style.display = "none";
    }
  }
});