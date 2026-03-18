/* ==========================================================================
[A 模組資訊]
ticketfee.js | 收費標準：直接顯示 PDF + 提供下載按鈕
流程：
1) 指定 PDF 路徑
2) 將 PDF 填入 iframe
3) 顯示下方下載按鈕
========================================================================== */

document.addEventListener("DOMContentLoaded", () => {
  const frameEl = document.getElementById("ticketfeeFrame");
  const viewerEl = document.getElementById("ticketfee");
  const downloadBlock = document.getElementById("ticketfeeDownloadBlock");
  const downloadLink = document.getElementById("ticketfeeDownloadLink");

  if (!frameEl || !viewerEl) return;

  const pdfPath = "ticketfee.pdf";
  const pdfName = "收費標準.pdf";

  try {
    frameEl.src = pdfPath;

    if (downloadLink && downloadBlock) {
      downloadLink.href = pdfPath;
      downloadLink.setAttribute("download", pdfName);
      downloadLink.textContent = "下載收費標準 PDF";
      downloadBlock.style.display = "flex";
    }
  } catch (err) {
    console.error(err);
    viewerEl.innerHTML = `
      <div class="ticketfee-error">
        無法載入收費標準 PDF，請確認檔案路徑是否正確
      </div>
    `;
    if (downloadBlock) downloadBlock.style.display = "none";
  }
});