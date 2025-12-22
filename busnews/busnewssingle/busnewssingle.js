document.addEventListener("DOMContentLoaded", async () => {
  const pageNewsId = document.getElementById("pageNewsId");
  const vId = document.getElementById("vId");
  const vDate = document.getElementById("vDate");
  const vRelat = document.getElementById("vRelat");
  const vSummary = document.getElementById("vSummary");
  const vInfo = document.getElementById("vInfo");

  const newsID = decodeURIComponent((location.hash || "").replace("#", "").trim());

  if (!newsID) {
    pageNewsId && (pageNewsId.textContent = "（未指定公告編號）");
    vInfo && (vInfo.textContent = "請從公告列表點進來。");
    return;
  }

  try {
    const res = await fetch("../busnews.json", { cache: "no-store" });
    if (!res.ok) throw new Error("讀取 busnews.json 失敗：" + res.status);

    const data = await res.json();
    const list = data["公告資訊"];
    if (!Array.isArray(list)) throw new Error("JSON 結構錯誤：找不到「公告資訊」陣列");

    const item = list.find(x => String(x.newsID) === String(newsID));
    if (!item) {
      pageNewsId && (pageNewsId.textContent = ` ${newsID}`);
      vInfo && (vInfo.textContent = "找不到此公告資料（公告編號不存在）");
      return;
    }

    pageNewsId && (pageNewsId.textContent = ` ${item.newsID}`);
    vId && (vId.textContent = item.newsID ?? "");
    vDate && (vDate.textContent = item.newsdate ?? "");
    vRelat && (vRelat.textContent = item.relat ?? "");
    vSummary && (vSummary.textContent = item.summary ?? "");
    vInfo && (vInfo.textContent = item.information ?? "");

  } catch (err) {
    console.error("公告詳情載入失敗：", err);
    vInfo && (vInfo.textContent = "公告詳情載入失敗（請看 Console）");
  }
});