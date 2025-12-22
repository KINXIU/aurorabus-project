document.addEventListener("DOMContentLoaded", async () => {
  const listEl = document.getElementById("ticketfee");
  if (!listEl) return;

  try {
    const res = await fetch("ticketfee.txt", { cache: "no-store" });
    if (!res.ok) throw new Error("讀取 ticketfee.txt 失敗：" + res.status);

    const raw = await res.text();

    // 解析規則：用「===」分段，每段第一行是左標籤，其餘是右側內容
    const blocks = raw
      .replace(/\r/g, "")
      .split("\n===\n")
      .map(b => b.trim())
      .filter(Boolean);

    const frag = document.createDocumentFragment();

    for (const block of blocks) {
      const lines = block.split("\n").map(s => s.trim()).filter(Boolean);
      if (lines.length === 0) continue;

      const label = lines[0];                 // 第一行：左邊分類
      const text = lines.slice(1).join("\n"); // 其餘：右邊說明（保留換行）

      const row = document.createElement("section");
      row.className = "fee-row";

      const left = document.createElement("div");
      left.className = "fee-label";
      left.innerHTML = label.replaceAll("/", "<br>"); // label 用 / 表示換行

      const right = document.createElement("div");
      right.className = "fee-text";
      right.textContent = text;

      row.append(left, right);
      frag.appendChild(row);
    }

    listEl.innerHTML = "";
    listEl.appendChild(frag);

  } catch (err) {
    console.error(err);
    listEl.innerHTML = `<p style="color:#fff;">無法載入收費標準內容，請確認 ticketfee.txt 路徑與 Live Server。</p>`;
  }
});