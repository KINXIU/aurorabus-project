/* ========================================================================== */
/* [A 模組資訊] ticketseatch.js | 票價查詢核心邏輯                               */
/* 流程：解析 URL 參數 → 載入票價 JSON → 建立下拉選單 → 依路線切換邏輯 → 計算票價   */
/* ========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", () => {
  console.log("[ticketseatch] loaded ✅");

  // ==========================================
  // 1. DOM 元素與全域變數宣告
  // ==========================================
  const els = {
    routeSelect: document.getElementById("routeSelect"),
    dirGo: document.getElementById("dirGo"),
    dirBack: document.getElementById("dirBack"),
    fromStop: document.getElementById("fromStop"),
    toStop: document.getElementById("toStop"),
    citizenCard: document.getElementById("citizenCard"),
    ticketResult: document.getElementById("ticketResult")
  };

  const DATA_URL = "ticketseatch.php";

  // 資料暫存區
  const state = {
    routes: [],
    stops: [],
    fareGo: [],
    fareBack: [],
    routeMap: {},
    currentRouteID: "",
    currentDir: "go",
    goBaseMap: {},
    backBaseMap: {},
    FBGoMap: {},
    FBBackMap: {}
  };

  // ==========================================
  // 2. 初始化與資料載入
  // ==========================================
  init();

  function init() {
    lockAll();
    clearResult();
    fetchData();
  }

  function fetchData() {
    fetch(DATA_URL, { cache: "no-store" })
      .then(res => {
        if (!res.ok) throw new Error(`HTTP 錯誤狀態：${res.status}`);
        return res.json();
      })
      .then(data => {
        if (data && data.error) {
          alert(`資料庫連線或查詢失敗！請聯繫阿偌亞客運客服中心 (03)495-9758\n錯誤代碼：${data.error}\n詳細訊息：${data.message}`);
          return;
        }
        processData(data);
        initRouteSelect();
        applyUrlRoute();
      })
      .catch(err => {
        console.error("❌ 票價資料載入失敗", err);
        alert("無法連接到後端伺服器獲取票價資料，請聯繫阿偌亞客運客服中心 (03)495-9758\n錯誤訊息：" + err.message);
        clearResult();
      });
  }

  function processData(data) {
    const payload = data?.data || data;
    state.routes = Array.isArray(payload?.["路線資料集"]) ? payload["路線資料集"] : [];
    state.stops = Array.isArray(payload?.["站點資訊"]) ? payload["站點資訊"] : [];
    state.fareGo = Array.isArray(payload?.["順行票價表"]) ? payload["順行票價表"] : [];
    state.fareBack = Array.isArray(payload?.["逆行票價表"]) ? payload["逆行票價表"] : [];

    // 建立路線對照表
    state.routeMap = {};
    state.routes.forEach(r => {
      const rid = String(r?.routeID || "").trim();
      if (rid) state.routeMap[rid] = r;
    });

    // 建立快取與索引 (市區公車 1->k)
    state.goBaseMap = buildBaseMap(state.fareGo, "stainstartno", "stainfinishno");
    state.backBaseMap = buildBaseMap(state.fareBack, "staoutstartno", "staoutfinishno");

    // 建立快取與索引 (國道客運 起迄對應)
    state.FBGoMap = buildFBMap(state.fareGo, "stainstartno", "stainfinishno");
    state.FBBackMap = buildFBMap(state.fareBack, "staoutstartno", "staoutfinishno");
  }

  function buildBaseMap(fareData, startKey, finishKey) {
    const map = {};
    fareData.forEach(row => {
      const rid = String(row?.routeID || "").trim();
      const s = Number(row?.[startKey]);
      const f = Number(row?.[finishKey]);
      if (!rid || !Number.isFinite(s) || !Number.isFinite(f) || s !== 1) return;
      
      if (!map[rid]) map[rid] = {};
      map[rid][f] = row;
    });
    return map;
  }

  function buildFBMap(fareData, startKey, finishKey) {
    const map = {};
    fareData.forEach(row => {
      const rid = String(row?.routeID || "").trim();
      const s = Number(row?.[startKey]);
      const f = Number(row?.[finishKey]);
      if (!rid || !Number.isFinite(s) || !Number.isFinite(f)) return;

      if (!map[rid]) map[rid] = {};
      if (!map[rid][s]) map[rid][s] = new Set();
      map[rid][s].add(f);
    });
    return map;
  }

  function applyUrlRoute() {
    const presetRouteID = getRouteIDFromURL();
    if (presetRouteID) {
      const option = els.routeSelect.querySelector(`option[value="${CSS.escape(presetRouteID)}"]`);
      if (option) {
        els.routeSelect.value = presetRouteID;
        els.routeSelect.dispatchEvent(new Event("change"));
      }
    }
  }

  // ==========================================
  // 3. UI 控制與渲染邏輯
  // ==========================================
  function initRouteSelect() {
    els.routeSelect.innerHTML = `<option value="">請選擇路線</option>`;
    
    Object.keys(state.routeMap)
      .sort(compareRouteID)
      .forEach(routeID => {
        const r = state.routeMap[routeID];
        const name = String(r?.routename || "").trim();
        const opt = document.createElement("option");
        opt.value = routeID;
        opt.textContent = name ? `${routeID} ${name}` : routeID;
        els.routeSelect.appendChild(opt);
      });
  }

  function lockAll() {
    els.dirGo.disabled = els.dirBack.disabled = true;
    els.fromStop.disabled = els.toStop.disabled = true;
    els.citizenCard.disabled = true;
    
    els.dirGo.checked = els.dirBack.checked = false;
    els.fromStop.innerHTML = `<option value="">請選擇上車站點</option>`;
    els.toStop.innerHTML = `<option value="">請選擇下車站點</option>`;
    els.fromStop.value = els.toStop.value = "";
  }

  function clearResult() {
    els.ticketResult.innerHTML = "";
  }

  function setDirectionText(routeObj) {
    const goSpan = els.dirGo.closest("label")?.querySelector("span");
    const backSpan = els.dirBack.closest("label")?.querySelector("span");
    const start = String(routeObj?.routestart || "").trim();
    const finish = String(routeObj?.routefinish || "").trim();
    
    if (goSpan) goSpan.textContent = finish ? `往 ${finish}` : "往";
    if (backSpan) backSpan.textContent = start ? `往 ${start}` : "往";
  }

  function rebuildStopsUI() {
    const rid = String(state.currentRouteID || "").trim();
    if (!rid) return;

    const routeObj = state.routeMap[rid] || {};
    const isFB = (routeObj.routearea === "FB" && routeObj.routestyle === "freeway");
    const dir = state.currentDir;
    const list = getStopsByRouteAndDir(rid, dir);

    const fromVal = els.fromStop.value ? Number(els.fromStop.value) : null;
    const toVal = els.toStop.value ? Number(els.toStop.value) : null;

    if (isFB) {
      handleFBStopsUI(rid, dir, list, fromVal, toVal);
      return;
    }

    handleCityStopsUI(list, fromVal, toVal);
  }

  function handleFBStopsUI(rid, dir, list, fromVal, toVal) {
    const map = (dir === "go") ? (state.FBGoMap[rid] || {}) : (state.FBBackMap[rid] || {});
    const allowFromSet = new Set(Object.keys(map).map(Number).filter(Number.isFinite));
    const fromList = list.filter(x => allowFromSet.has(x.val));

    fillSelectOptions(els.fromStop, fromList, "請選擇上車站點", null, null, fromVal);

    if (Number.isFinite(fromVal) && map[fromVal]) {
      const allowToSet = map[fromVal];
      const toList = list.filter(x => allowToSet.has(x.val));
      fillSelectOptions(els.toStop, toList, "請選擇下車站點", null, null, toVal);
    } else {
      els.toStop.innerHTML = `<option value="">本路線須先選擇上車站點</option>`;
      els.toStop.value = "";
    }
  }

  function handleCityStopsUI(list, fromVal, toVal) {
    const firstVal = list[0]?.val ?? null;
    const lastVal = list[list.length - 1]?.val ?? null;

    let toMin = firstVal, toMax = lastVal;
    let fromMin = firstVal, fromMax = lastVal;

    if (Number.isFinite(fromVal)) toMin = fromVal + 1;
    if (Number.isFinite(toVal)) fromMax = toVal - 1;

    if (Number.isFinite(toMin) && Number.isFinite(toMax) && toMin > toMax) { toMin = 999999; toMax = -999999; }
    if (Number.isFinite(fromMin) && Number.isFinite(fromMax) && fromMin > fromMax) { fromMin = 999999; fromMax = -999999; }

    const keepFrom = Number.isFinite(fromVal) ? fromVal : null;
    const keepTo = Number.isFinite(toVal) ? toVal : null;

    fillSelectOptions(els.fromStop, list, "請選擇上車站點", fromMin, fromMax, keepFrom);
    fillSelectOptions(els.toStop, list, "請選擇下車站點", toMin, toMax, keepTo);
  }

  function fillSelectOptions(selectEl, list, placeholder, minVal, maxVal, keepValue) {
    selectEl.innerHTML = `<option value="">${placeholder}</option>`;
    list.forEach(item => {
      if ((minVal != null && item.val < minVal) || (maxVal != null && item.val > maxVal)) return;
      const opt = document.createElement("option");
      opt.value = String(item.val);
      opt.textContent = item.name;
      selectEl.appendChild(opt);
    });

    if (keepValue != null && Array.from(selectEl.options).some(o => o.value === String(keepValue))) {
      selectEl.value = String(keepValue);
    } else {
      selectEl.value = "";
    }
  }

  function renderSimple(lines) {
    const html = lines.map(line => {
      const safe = escapeHtml(line);
      const marked = safe.replace(/(\d+)\s*(元|點)/g, `<span class="money">$1</span> $2`);
      return `<div>${marked}</div>`;
    }).join("");
  
    els.ticketResult.innerHTML = `<div class="result-card">${html}</div>`;
  }

  // ==========================================
  // 4. 計算與顯示票價主流程 (tryRender)
  // ==========================================
  function tryRender() {
    clearResult();

    const rid = String(state.currentRouteID || "").trim();
    if (!rid) return;

    const routeObj = state.routeMap[rid] || {};
    const area = String(routeObj.routearea || "").trim();
    const style = String(routeObj.routestyle || "").trim();

    const isNTP = (area === "NTP" && style === "city");
    const isTY = (area === "TY" && style === "city");
    const isFB = (area === "FB" && style === "freeway");

    const fromVal = Number(els.fromStop.value);
    const toVal = Number(els.toStop.value);

    if (!Number.isFinite(fromVal) || !Number.isFinite(toVal) || toVal <= fromVal) return;

    const title = `${rid} ${String(routeObj.routename || "").trim()}`.trim();
    const citizenChecked = isTY && els.citizenCard.checked;

    // --- 新北段次計費 ---
    if (isNTP) {
      const info = calcNTPStagesFare(rid, state.currentDir, fromVal, toVal);
      if (!info) return;

      renderSimple([
        title,
        `普通票 ${info.normal} 元`,
        `學生投現 ${info.studentCash} 元`,
        `學生刷卡 ${info.studentCard} 元`,
        `優待卡 ${info.half} 元`,
        `愛心卡 ${info.half} 元`,
        `敬老卡 ${info.half} 點`,
      ]);
      return;
    }

    // --- 桃園里程計費 ---
    if (isTY) {
      const info = calcTYMileageFare(rid, state.currentDir, fromVal, toVal, citizenChecked);
      if (!info) return;

      if (!info.citizen) {
        renderSimple([title, `全票 ${info.full} 元`]);
      } else {
        renderSimple([
          title,
          `全票 ${info.full} 元`,
          `半票 ${info.half} 元`,
          `市民卡學生票 ${info.citizenStudent} 元`,
          `市民卡學生票須持有桃園市民卡學生卡方可享有優惠`,
        ]);
      }
      return;
    }

    // --- 國道客運計費 ---
    if (isFB) {
      const info = calcFBFare(rid, state.currentDir, fromVal, toVal);
      if (!info) return;

      const ft = String(routeObj.feetickettype || "").trim().toLowerCase();
      let msg = "部分國道路線可直接刷卡搭乘"; // 預設訊息

      if (ft === "swipe card") {
        msg = "本路線為直接刷卡搭乘";
      } else if (ft === "all") {
        msg = "本路線可訂票或刷卡搭乘";
      }

      renderSimple([
        title,
        `全票 ${info.full} 元`,
        `半票 ${info.half} 元`,
        msg
      ]);
      return;
    }
  }

  // ==========================================
  // 5. 票價演算法實作區
  // ==========================================
  function calcNTPStagesFare(rid, dir, fromNo, toNo) {
    const rowTo = getBaseRow(rid, dir, toNo);
    if (!rowTo) return null;

    const stageTo = Number(rowTo.stafinishstages);
    let stageFrom = NaN;

    if (fromNo === 1) {
      stageFrom = Number(rowTo.stastartstages);
    } else {
      const rowFrom = getBaseRow(rid, dir, fromNo);
      if (rowFrom) stageFrom = Number(rowFrom.stafinishstages);
    }

    if (!Number.isFinite(stageTo) || !Number.isFinite(stageFrom)) return null;

    const diff = Math.abs(stageTo - stageFrom);
    const segments = diff + 1;
    const normal = segments * 15;

    return { 
      normal, 
      studentCash: normal, 
      studentCard: Math.ceil(normal * 0.8), 
      half: Math.ceil(normal * 0.5) 
    };
  }

  function calcTYMileageFare(rid, dir, fromNo, toNo, citizenChecked) {
    const rowTo = getBaseRow(rid, dir, toNo);
    if (!rowTo) return null;

    const kmTo = Number(dir === "go" ? rowTo.stainkm : rowTo.staoutkm);
    if (!Number.isFinite(kmTo)) return null;

    let dist = 0;
    if (fromNo === 1) {
      dist = Math.abs(kmTo);
    } else {
      const rowFrom = getBaseRow(rid, dir, fromNo);
      const kmFrom = rowFrom ? Number(dir === "go" ? rowFrom.stainkm : rowFrom.staoutkm) : NaN;
      if (!Number.isFinite(kmFrom)) return null;
      dist = Math.abs(kmTo - kmFrom);
    }

    let full = dist <= 8 ? 18 : Math.ceil((dist - 8) * 2.58 + 18);
    if (citizenChecked && full > 60) full = 60;

    if (!citizenChecked) return { citizen: false, full, dist };

    return { 
      citizen: true, 
      full, 
      half: Math.ceil(full * 0.5), 
      citizenStudent: Math.ceil(full * 0.75), 
      dist 
    };
  }

  function calcFBFare(rid, dir, fromNo, toNo) {
    const fareArray = dir === "go" ? state.fareGo : state.fareBack;
    const startKey = dir === "go" ? "stainstartno" : "staoutstartno";
    const finishKey = dir === "go" ? "stainfinishno" : "staoutfinishno";

    const row = fareArray.find(x => 
      String(x?.routeID || "").trim() === rid && 
      Number(x?.[startKey]) === Number(fromNo) && 
      Number(x?.[finishKey]) === Number(toNo)
    );

    if (!row) return null;

    const full = Number(row.FBfare || 0);
    if (!Number.isFinite(full) || full <= 0) return null;

    return { full, half: Math.ceil(full * 0.5) };
  }

  // ==========================================
  // 6. 工具與輔助函數
  // ==========================================
  function getBaseRow(rid, dir, k) {
    return dir === "go" ? (state.goBaseMap[rid]?.[k] || null) : (state.backBaseMap[rid]?.[k] || null);
  }

  function getStopsByRouteAndDir(routeID, dir) {
    return state.stops
      .filter(s => String(s?.routeID || "").trim() === routeID)
      .map(s => ({
        name: String(s?.staname || "").trim(),
        val: dir === "go" ? Number(s?.stainno || 0) : Number(s?.staoutno || 0)
      }))
      .filter(x => x.name && Number.isFinite(x.val) && x.val > 0)
      .sort((a, b) => a.val - b.val);
  }

  function getRouteIDFromURL() {
    const u = new URL(window.location.href);
    const p = u.searchParams;
    let finalID = (String(p.get("routeID") || "") || String(p.get("route") || "")).trim();

    if (!finalID) {
      try { finalID = String(sessionStorage.getItem("AB_LAST_ROUTEID") || "").trim(); } catch (_) {}
    }

    if (finalID) {
      p.set("routeID", finalID);
      p.set("route", finalID);
      history.replaceState({}, "", u.toString());
      try { sessionStorage.setItem("AB_LAST_ROUTEID", finalID); } catch (_) {}
    }
    return finalID;
  }

  function compareRouteID(a, b) {
    const pa = String(a).trim().match(/^(\d+)([A-Z]*)$/i);
    const pb = String(b).trim().match(/^(\d+)([A-Z]*)$/i);
    if (!pa || !pb) return String(a).localeCompare(String(b), "zh-Hant");
    const numA = Number(pa[1]), numB = Number(pb[1]);
    if (numA !== numB) return numA - numB;
    return (pa[2] || "").toUpperCase().localeCompare((pb[2] || "").toUpperCase());
  }

  function escapeHtml(str) {
    return String(str).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
  }

  // ==========================================
  // 7. 事件監聽綁定
  // ==========================================
  els.routeSelect.addEventListener("change", () => {
    state.currentRouteID = String(els.routeSelect.value || "").trim();
    clearResult();

    if (!state.currentRouteID) {
      lockAll();
      return;
    }

    const r = state.routeMap[state.currentRouteID] || {};
    setDirectionText(r);

    els.dirGo.disabled = els.dirBack.disabled = false;
    els.fromStop.disabled = els.toStop.disabled = false;
    
    els.dirGo.checked = true;
    els.dirBack.checked = false;
    state.currentDir = "go";

    const isTY = (r.routearea === "TY" && r.routestyle === "city");
    els.citizenCard.disabled = !isTY;
    els.citizenCard.checked = false;

    els.fromStop.value = els.toStop.value = "";
    rebuildStopsUI();
  });

  els.dirGo.addEventListener("change", () => {
    if (!els.dirGo.checked) return;
    state.currentDir = "go";
    clearResult();
    els.fromStop.value = els.toStop.value = "";
    rebuildStopsUI();
  });

  els.dirBack.addEventListener("change", () => {
    if (!els.dirBack.checked) return;
    state.currentDir = "back";
    clearResult();
    els.fromStop.value = els.toStop.value = "";
    rebuildStopsUI();
  });

  els.fromStop.addEventListener("change", () => {
    rebuildStopsUI();
    tryRender();
  });

  els.toStop.addEventListener("change", () => {
    rebuildStopsUI();
    tryRender();
  });

  els.citizenCard.addEventListener("change", () => {
    tryRender();
  });

});
/* ========================================================================== */