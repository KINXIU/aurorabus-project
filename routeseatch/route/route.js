document.addEventListener("DOMContentLoaded", async () => {
  const params = new URLSearchParams(location.search);
  const routeID = (params.get("route") || "").trim();

  const titleEl = document.getElementById("pageRouteTitle");
  const billingEl = document.getElementById("billingText");
  const imgEl = document.getElementById("routeImg");
  const keyListEl = document.getElementById("keyStopList");
  const newsRowsEl = document.getElementById("newsRows");
  const routeNoInNews = document.getElementById("routeNoInNews");

  const btnTime = document.getElementById("btnTime");
  const btnFare = document.getElementById("btnFare");

  const JSON_PATH = "../routeseatch.json"; // route/ 回上一層

  if (!routeID) {
    if (titleEl) titleEl.textContent = "（未指定路線）";
    return;
  }

  // 先留：按鈕帶 route 參數（你之後要不要用再說）
  btnTime?.addEventListener("click", () => {
    location.href = `../../timeseatch/timeseatch.html?route=${encodeURIComponent(routeID)}`;
  });
  btnFare?.addEventListener("click", () => {
    location.href = `../../ticketseatch/ticketseatch.html?route=${encodeURIComponent(routeID)}`;
  });

  const setText = (el, text) => { if (el) el.textContent = text ?? ""; };

  try {
    const res = await fetch(JSON_PATH, { cache: "no-store" });
    if (!res.ok) throw new Error("讀取 routeseatch.json 失敗：" + res.status);
    const data = await res.json();

    const routes = data["路線資料集"];
    const stops = data["路線站點"];
    const news = data["路線公告"];

    if (!Array.isArray(routes)) throw new Error("結構錯誤：找不到「路線資料集」陣列");
    if (!Array.isArray(stops)) throw new Error("結構錯誤：找不到「路線站點」陣列");
    if (!Array.isArray(news)) throw new Error("結構錯誤：找不到「路線公告」陣列");

    const r = routes.find(x => String(x.routeID) === String(routeID));
    if (!r) {
      setText(titleEl, `${routeID}（找不到此路線）`);
      return;
    }

    // 標題：973 蘆洲-汐止
    setText(titleEl, `${r.routeID} ${r.routename || ""}`.trim());
    setText(routeNoInNews, r.routeID);

    // 收費方式
    setText(billingEl, r.tickettype || "");

    // ✅ 路線簡圖（自動修正常見資料夾命名差異）
function normalizeRouteImgPath(p = "") {
  let path = String(p).replace(/^\/+/, "").trim();
  if (!path) return "";

  // 9021 特例：你現在資料夾是 route/HWAShighway/
  if (String(routeID) === "9021") {
    // 不管原本寫什麼，都強制改成你要的正確路徑
    return "route/HWAShighway/route9021.png";
  }

  // （可選）如果你之後還會遇到 hwas -> HWAShighway 這種差異，也可以一起救：
  path = path.replace(/^route\/hwas\//i, "route/HWAShighway/");
  return path;
}

if (imgEl) {
  const fixed = normalizeRouteImgPath(r.routeimg);
  if (fixed) {
    const imgUrl = new URL("../" + fixed, location.href).toString();
    imgEl.style.display = "block";
    imgEl.src = imgUrl;

    imgEl.onerror = () => {
      imgEl.style.display = "none";
      const wrap = imgEl.closest(".map-wrap");
      if (wrap) wrap.insertAdjacentHTML("beforeend",
        `<div class="img-missing">找不到路線簡圖：${fixed}</div>`
      );
    };
  } else {
    imgEl.style.display = "none";
  }
}

    // ✅ 重點站點：keysta != null，全取出並排序（小→大）
    const keyStops = stops
      .filter(s => String(s.routeID) === String(routeID) && s.keysta !== null && s.keysta !== undefined && s.keysta !== "")
      .map(s => ({ k: Number(s.keysta), name: s.staname }))
      .filter(x => Number.isFinite(x.k) && x.name)
      .sort((a, b) => a.k - b.k);

    if (keyListEl) {
      keyListEl.innerHTML = "";
      if (!keyStops.length) {
        keyListEl.innerHTML = `<li><span class="k-name">（無重點站點資料）</span></li>`;
      } else {
        keyStops.forEach(x => {
          const li = document.createElement("li");
          li.innerHTML = `<span class="k-label">捷運站點:</span><span class="k-name">${x.name}</span>`;
          keyListEl.appendChild(li);
        });
      }
    }

    // ✅ 公告：relat == routeID，且 newsID 可點進單一公告頁
    const relatedNews = news.filter(n => String(n.relat) === String(routeID));

    if (newsRowsEl) {
      newsRowsEl.innerHTML = "";

      if (!relatedNews.length) {
        newsRowsEl.innerHTML = `<div class="news-row empty">此路線無公告</div>`;
      } else {
        relatedNews.forEach(n => {
          const nid = encodeURIComponent(n.newsID ?? "");
          const toSingle = `../../busnews/busnewssingle/busnewssingle.html#${nid}`;

          const row = document.createElement("div");
          row.className = "news-row";
          row.innerHTML = `
            <div><a class="news-link" href="${toSingle}">${n.newsID ?? ""}</a></div>
            <div>${n.newsdate ?? ""}</div>
            <div>${n.relat ?? ""}</div>
            <div class="summary">${n.summary ?? ""}</div>
          `;
          newsRowsEl.appendChild(row);
        });
      }
    }

  } catch (err) {
    console.error("[route] load failed:", err);
    setText(titleEl, `${routeID}（載入失敗）`);
  }
});