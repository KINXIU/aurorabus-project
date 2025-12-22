/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] ticketfee.js | 收費標準：讀 ticketfee.txt → 以 === 分段 → 渲染左右欄 */ // 模組註解-資訊
/* TXT 規則：段落用「===」分隔；第一行=左標籤；其餘行=右側內容（保留換行） */ // 模組註解-規則
/* ========================================================================== */ // 模組註解-框線
document.addEventListener("DOMContentLoaded", async () => { // 入口：DOM 完成
  const listEl = document.getElementById("ticketfee"); // 容器
  if (!listEl) return; // 不在本頁就結束
  try { // try：載入
    const res = await fetch("ticketfee.txt", { cache: "no-store" }); // fetch txt（禁快取）
    if (!res.ok) throw new Error("讀取 ticketfee.txt 失敗：" + res.status); // HTTP 檢查
    const raw = await res.text(); // 讀文本
    const blocks = raw // 切段落
      .replace(/\r/g, "") // 去 CR
      .split("\n===\n") // 以 === 分段
      .map(b => b.trim()) // trim
      .filter(Boolean); // 去空
    const frag = document.createDocumentFragment(); // 使用 fragment 減少重排
    for (const block of blocks) { // 逐段處理
      const lines = block.split("\n").map(s => s.trim()).filter(Boolean); // 切行 + 清理
      if (lines.length === 0) continue; // 空段跳過
      const label = lines[0]; // 左欄標籤
      const text = lines.slice(1).join("\n"); // 右欄內容（保留換行）
      const row = document.createElement("section"); // 建 row
      row.className = "fee-row"; // 套 class
      const left = document.createElement("div"); // 左欄 div
      left.className = "fee-label"; // 套 class
      left.innerHTML = label.replaceAll("/", "<br>"); // / 換行
      const right = document.createElement("div"); // 右欄 div
      right.className = "fee-text"; // 套 class
      right.textContent = text; // 塞文字（保留換行）
      row.append(left, right); // 左右加入 row
      frag.appendChild(row); // row 加入 fragment
    } // for 結束
    listEl.innerHTML = ""; // 清空容器
    listEl.appendChild(frag); // 一次插入
  } catch (err) { // catch：失敗
    console.error(err); // 印錯誤
    listEl.innerHTML = `<p style="color:#fff;">無法載入收費標準內容，請確認 ticketfee.txt 路徑與 Live Server。</p>`; // UI 提示
  } // try/catch 結束
}); // DOMContentLoaded 結束