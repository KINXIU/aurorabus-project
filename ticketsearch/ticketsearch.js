/* ========================================================================== */
/* [A 模組資訊] ticketsearch.js | 票價查詢核心邏輯                               */
/* 流程：解析 URL 參數 → 載入票價 JSON → 建立下拉選單 → 依路線切換邏輯 → 計算票價   */
/* ========================================================================== */

"use strict";

document.addEventListener("DOMContentLoaded", () => {
  console.log("[ticketsearch] loaded ✅");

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

  const DATA_URL = "ticketsearch.php";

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
      .then(async res => {
        const raw = await res.text();
        let data = null;
        try {
          data = JSON.parse(raw);
        } catch {
          data = null;
        }

        if (!res.ok || !data || data.success !== true || !data.data) {
          throw new Error((data && data.message) ? data.message : `HTTP 錯誤狀態：${res.status}`);
        }

        return data;
      })
      .then(data => {
        console.log("[ticketsearch] API raw data", data);
        processData(data.data);
        initRouteSelect();
        applyUrlRoute();
      })
      .catch(err => {
        console.error("票價查詢資料載入失敗", err);
        alert("無法連接到後端伺服器獲取票價資料，請聯繫阿偌亞客運客服中心 (03)495-9758\n錯誤訊息：" + err.message);
        clearResult();
      });
  }

});
/* ========================================================================== */