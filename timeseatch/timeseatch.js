/* ========================================================================== */ 
/* [A 模組資訊] timeseatch.js | 時刻查詢：路線與發車日互相篩選 → 顯示班次 */ 
/* 流程：載入 JSON → 建路線與發車日下拉 (雙向聯動篩選) → 渲染時刻表 */ 
/* 資料來源：timeseatch.php（PHP 導出之虛擬 JSON）（路線資料集 / 時刻表） */ 
/* 原則：本檔只負責時刻查詢互動與渲染；不改動資料來源 */ 
/* ========================================================================== */ 

document.addEventListener("DOMContentLoaded", async () => {

  console.log("[timeseatch] loaded ✅");

  const getPresetRouteIDAndFixURL = () => {
    const u = new URL(window.location.href);
    const p = u.searchParams;
    const rid = String(p.get("routeID") || "").trim();
    const legacy = String(p.get("route") || "").trim();
    let finalID = rid || legacy || "";

    if (!finalID) {
      try { finalID = String(sessionStorage.getItem("AB_LAST_ROUTEID") || "").trim(); } catch (_) {}
    }
    if (finalID) {
      try { sessionStorage.setItem("AB_LAST_ROUTEID", finalID); } catch (_) {}
      if (!rid) p.set("routeID", finalID);
      if (!legacy) p.set("route", finalID);
      history.replaceState({}, "", u.toString());
    }
    return finalID;
  };

  const routeSelect = document.getElementById("routeSelect");
  const daySelect = document.getElementById("daySelect");
  const resultBox = document.getElementById("timeResultBox");

  let routesList = [];
  let timetableData = {};
  let routeNameMap = {};

  const compareRouteID = (a, b) => {
    const pa = String(a).trim().match(/^(\d+)([A-Z]*)$/i);
    const pb = String(b).trim().match(/^(\d+)([A-Z]*)$/i);
    if (!pa || !pb) return String(a).localeCompare(String(b));
    const na = Number(pa[1]), nb = Number(pb[1]);
    if (na !== nb) return na - nb;
    const sa = (pa[2] || "").toUpperCase(), sb = (pb[2] || "").toUpperCase();
    if (!sa && sb) return -1;
    if (sa && !sb) return 1;
    return sa.localeCompare(sb);
  };

  const loadTimetableJSON = async () => {
    const res = await fetch("timeseatch.php", { cache: "no-store" });
    if (!res.ok) throw new Error("讀取 timeseatch.php 失敗：" + res.status);
    return res.json();
  };

  // ==========================================
  // ✅ 核心：雙向下拉選單同步更新邏輯
  // ==========================================
  function syncDropdowns() {
    const targetRoute = routeSelect.value;
    const targetDay = daySelect.value;

    // 1. 根據目前選定的「發車日」過濾「路線」
    routeSelect.innerHTML = `<option value="">請選擇路線</option>`;
    Object.keys(timetableData).slice().sort(compareRouteID).forEach(routeID => {
      // 如果路線資料集中顯示停駛則時刻表不顯示該路線之任何資料
      if (!routeNameMap[routeID]) return;
      // 如果選了平常日，但該路線沒有平常日資料，則隱藏該路線
      if (targetDay === "ord" && !timetableData[routeID].ord) return;
      // 如果選了假日，但該路線沒有假日資料，則隱藏該路線
      if (targetDay === "holi" && !timetableData[routeID].holi) return;

      const opt = document.createElement("option");
      opt.value = routeID;
      const name = routeNameMap[routeID] ? ` ${routeNameMap[routeID]}` : "";
      opt.textContent = `${routeID}${name}`;
      routeSelect.appendChild(opt);
    });

    // 嘗試恢復剛才選定的路線
    if (Array.from(routeSelect.options).some(o => o.value === targetRoute)) {
      routeSelect.value = targetRoute;
    } else {
      routeSelect.value = "";
    }

    // 2. 根據最新選定的「路線」過濾「發車日」
    const activeRoute = routeSelect.value;
    daySelect.innerHTML = `<option value="">請選擇發車日</option>`;

    let hasOrd = true;
    let hasHoli = true;

    if (activeRoute && timetableData[activeRoute]) {
      hasOrd = !!timetableData[activeRoute].ord;
      hasHoli = !!timetableData[activeRoute].holi;
    }

    if (hasOrd) {
      const o = document.createElement("option");
      o.value = "ord";
      o.textContent = "平常日";
      daySelect.appendChild(o);
    }
    if (hasHoli) {
      const o = document.createElement("option");
      o.value = "holi";
      o.textContent = "例假日";
      daySelect.appendChild(o);
    }

    // 嘗試恢復剛才選定的發車日
    if (Array.from(daySelect.options).some(o => o.value === targetDay)) {
      daySelect.value = targetDay;
    } else {
      daySelect.value = "";
    }
  }

  // ==========================================
  // 畫面渲染邏輯
  // ==========================================
  function tryRender() {
    resultBox.innerHTML = ""; // 先清空結果

    const rid = routeSelect.value;
    const dayType = daySelect.value;

    if (!rid || !dayType) return; // 兩個都選齊了才顯示時刻表

    const dayData = timetableData?.[rid]?.[dayType];
    
    let times = [];
    let first = "";
    let last = "";

    if (Array.isArray(dayData)) {
      times = dayData;
      first = times[0]?.time || "";
      last = times[times.length - 1]?.time || "";
    } else if (dayData && typeof dayData === "object") {
      times = Array.isArray(dayData.times) ? dayData.times : [];
      first = dayData.firstshift;
      last = dayData.lastshift;
      if (!first) first = times[0]?.time || "";
      if (!last) last = times[times.length - 1]?.time || "";
    }

    if (!times.length) {
      resultBox.innerHTML = `<div class="no-data">查無時刻資料</div>`;
      return;
    }

    const wrapper = document.createElement("div");
    wrapper.className = "time-table";

    const head = document.createElement("div");
    head.className = "time-head";
    const nm = routeNameMap[rid] ? ` ${routeNameMap[rid]}` : "";
    head.textContent = `${rid}${nm}`;
    wrapper.appendChild(head);

    const meta = document.createElement("div");
    meta.className = "time-meta";
    meta.innerHTML = `
      <div class="meta-item">首班發車時間 <span class="meta-datatime">${first || "—"}</span></div>
      <div class="meta-item">末班發車時間 <span class="meta-datatime">${last || "—"}</span></div>
    `;
    wrapper.appendChild(meta);

    const list = document.createElement("div");
    list.className = "time-list";

    times.forEach(item => {
      const it = document.createElement("div");
      it.className = "time-item";
      it.textContent = item.time || "";
      list.appendChild(it);
    });

    wrapper.appendChild(list);
    resultBox.appendChild(wrapper);
  }

  // ==========================================
  // 初始化與事件綁定
  // ==========================================
  try {
    const data = await loadTimetableJSON();
    const payload = data?.data || data;
    routesList = Array.isArray(payload?.["路線資料集"]) ? payload["路線資料集"] : [];
    timetableData = (payload?.["時刻表"] && typeof payload["時刻表"] === "object") ? payload["時刻表"] : {};

    routesList.forEach(r => {
      const id = String(r?.routeID ?? "").trim();
      if (!id) return;
      routeNameMap[id] = String(r?.routename ?? "").trim();
    });

    // 初始狀態下，開放所有路線與發車日
    syncDropdowns();

    // 檢查是否有網址紀錄的路線
    let presetRouteID = getPresetRouteIDAndFixURL();
    if (presetRouteID && routeSelect.querySelector(`option[value="${presetRouteID}"]`)) {
      routeSelect.value = presetRouteID;
      syncDropdowns(); // 再次同步以篩選發車日
      tryRender();
    }
  } catch (err) {
    console.error("[timeseatch] load error ❌", err);
    resultBox.innerHTML = `<div class="no-data">資料載入失敗：${err.message}</div>`;
    return;
  }

  routeSelect.addEventListener("change", () => {
    syncDropdowns();
    tryRender();
  });

  daySelect.addEventListener("change", () => {
    syncDropdowns();
    tryRender();
  });

});
/* ========================================================================== */