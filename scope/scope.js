/* ==========================================================================
[A 模組資訊]
檔案名稱：scope.js
用途：營運範圍主頁（PDF 顯示 + 下載按鈕）
========================================================================== */

document.addEventListener("DOMContentLoaded", () => {
  const frameEl = document.getElementById("scopeFrame");
  const viewerEl = document.getElementById("scope");
  const downloadBlock = document.getElementById("scopeDownloadBlock");
  const downloadLink = document.getElementById("scopeDownloadLink");

  if (!frameEl || !viewerEl) return;

  const pdfPath = "scope.pdf";
  const pdfName = "營運範圍.pdf";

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
      <div class="scope-error">
        無法載入營運範圍 PDF，請確認檔案路徑是否正確
      </div>
    `;
    if (downloadBlock) downloadBlock.style.display = "none";
  }
});